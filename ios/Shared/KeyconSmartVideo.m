// KeyconSmartVideo (iOS) — vídeos prontos para colar na conversa, no APP e no TECLADO.
// ---------------------------------------------------------------------------
// O teclado do iPhone só consegue pôr um vídeo na conversa pela área de
// transferência, e com vídeo grande isso falha. Aqui o vídeo é analisado e:
//   • já serve (H.264 ou HEVC, áudio AAC, dentro do limite): vai como está (o MOV só
//     troca a embalagem para MP4, sem recomprimir);
//   • não serve: ganha uma SEGUNDA versão, MP4 H.264 + AAC, com a maior resolução
//     (1080p, 720p ou 480p) e o maior bitrate que cabem no limite para a duração dele.
// O original (no aparelho e no Locker) nunca é alterado. A conversão: KeyconVideoEncoder.m.
//
// As versões prontas ficam no App Group (Library/Caches/smart-video): o app prepara antes
// (enquanto o vídeo sobe para o Locker e aos poucos, para os antigos) e o teclado só pega.
// O nome no cache vem do caminho do arquivo na nuvem, sem a assinatura do link (que muda
// quando o link é renovado).
//
// Quando a pessoa troca de app no meio, o iPhone interrompe a conversão: o vídeo baixado
// fica guardado no App Group e a próxima tentativa (do teclado ou do app) parte dele. No
// teclado, um vídeo 4K pode passar da memória: a conversão para antes de o iPhone fechar o
// teclado, tenta uma resolução menor e, se não der, deixa o vídeo, já baixado, marcado para
// o app preparar primeiro ("Marca do teclado").
//
// Este arquivo entra nos dois alvos (ios/project.yml: pasta Shared).
#import "KeyconSmartVideo.h"

#import <CommonCrypto/CommonDigest.h>
#import <TargetConditionals.h>
#import <os/proc.h>
#import <sys/utsname.h>
#if TARGET_OS_IPHONE
#import <UIKit/UIKit.h>
#endif
#import "KeyconVideoEncoder.h"

static NSString *const kGroup = @"group.com.keycon.app";
static NSString *const kLimitKey = @"smartVideo.limitMB";
static NSString *const kModeKey = @"smartVideo.copyMode";

static const long long kMB = 1024 * 1024;
/// Limite de partida, até os testes em iPhone: o mesmo teto (25 MB) que o teclado já usava, com folga.
static const NSInteger kDefaultLimitMB = 24;
static const NSInteger kMinLimitMB = 5;
static const NSInteger kMaxLimitMB = 2000;
/// Espaço das versões prontas no iPhone (as menos usadas saem primeiro).
static const long long kCacheBudget = 1024LL * 1024 * 1024;
/// Espaço dos vídeos baixados que esperam outra tentativa (os mais antigos saem primeiro).
static const long long kSourceBudget = 2LL * 1024 * 1024 * 1024;
static const int kMaxAttempts = 3;

/// Memória que sobra para o teclado: abaixo da primeira, começa em 480p; abaixo da segunda,
/// não começa outra tentativa; abaixo da terceira, para, antes que o iPhone feche o teclado.
static const long long kMemoryFor720 = 25 * 1024 * 1024;
static const long long kMemoryTight = 15 * 1024 * 1024;
static const long long kMemoryStop = 6 * 1024 * 1024;

/// O vídeo que ainda está subindo tem um endereço provisório; no fim do envio, `adopt` troca pelo definitivo.
static NSString *const kPendingScheme = @"keycon-upload";

/// O vídeo que o app está baixando do Locker, e quanto ele já converteu (a barra do app; ver `getProgress`).
static NSURLSessionDownloadTask *gDownload;
static NSURL *gDownloadURL;
/// Como o iPhone chama os pedaços dos downloads, na pasta temporária.
static NSString *const kPartPrefix = @"CFNetworkDownload_";
static double gConverted;
/// Quantas vezes os vídeos prontos foram apagados: o que estava sendo baixado antes disso não volta.
static NSInteger gClears;
/// Quantos arquivos o "Enviar pelo KEYCON" está baixando (KeyconShare.m), na mesma pasta temporária
static NSInteger gShareDownloads;
/// Alguma conversão já andou neste processo (ver `encoderWorks`).
static BOOL gEncoderWorks;

@implementation KeyconSmartVideo

RCT_EXPORT_MODULE(KeyconSmartVideo)

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

/** Um vídeo por vez: converter é pesado para o celular. */
+ (dispatch_queue_t)workQueue {
  static dispatch_queue_t q;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    q = dispatch_queue_create("com.keycon.smartvideo",
                              dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
  });
  return q;
}

#pragma mark - Ajustes (App Group: o app grava, o teclado lê)

+ (NSUserDefaults *)defaults {
  static NSUserDefaults *defaults;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    defaults = [[NSUserDefaults alloc] initWithSuiteName:kGroup] ?: [NSUserDefaults standardUserDefaults];
  });
  return defaults;
}

+ (long long)pasteLimitBytes {
  NSInteger mb = [[self defaults] integerForKey:kLimitKey];
  if (mb < kMinLimitMB || mb > kMaxLimitMB) mb = kDefaultLimitMB;
  return (long long)mb * kMB;
}

+ (NSString *)copyMode {
  NSString *mode = [[self defaults] stringForKey:kModeKey];
  return [mode isEqualToString:@"data"] || [mode isEqualToString:@"file"] ? mode : @"auto";
}

#pragma mark - Pastas

+ (NSURL *)groupCaches {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *group = [fm containerURLForSecurityApplicationGroupIdentifier:kGroup];
  return group ? [group URLByAppendingPathComponent:@"Library/Caches" isDirectory:YES]
               : [fm URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
}

/** As versões prontas, vistas pelo app e pelo teclado. */
+ (NSURL *)cacheDir {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [[self groupCaches] URLByAppendingPathComponent:@"smart-video" isDirectory:YES];
  if (![fm fileExistsAtPath:dir.path]) {
    [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
    // Dá para refazer: não ocupa o backup do iPhone
    [dir setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
  }
  return dir;
}

/** A pasta temporária deste processo (o app não vê a do teclado, nem o contrário). */
+ (NSURL *)temp {
  return [NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES];
}

/** Uma pasta de passagem; o que ficou de uma vez anterior sai depois de `age` segundos. */
+ (NSURL *)folder:(NSString *)name under:(NSURL *)parent keepingFor:(NSTimeInterval)age {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [parent URLByAppendingPathComponent:name isDirectory:YES];
  if (![fm fileExistsAtPath:dir.path]) {
    [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
    [dir setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
  }
  static NSMutableSet<NSString *> *swept;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    swept = [NSMutableSet set];
  });
  @synchronized(swept) {
    if ([swept containsObject:name]) return dir;
    [swept addObject:name];
  }
  for (NSString *old in [fm contentsOfDirectoryAtPath:dir.path error:nil]) {
    NSURL *file = [dir URLByAppendingPathComponent:old];
    NSDate *date = [fm attributesOfItemAtPath:file.path error:nil].fileModificationDate;
    if (!date || -date.timeIntervalSinceNow > age) KeyconVideoRemove(file);
  }
  return dir;
}

/** Onde a conversão grava antes de ir para o cache (uma versão pela metade nunca aparece como pronta). */
+ (NSURL *)scratchFile {
  NSURL *dir = [self folder:@"smart-video-tmp" under:[self temp] keepingFor:60 * 60];
  return [dir URLByAppendingPathComponent:[[NSUUID UUID].UUIDString stringByAppendingPathExtension:@"mp4"]];
}

/**
 * Os vídeos baixados, até ficarem prontos. No App Group: se o iPhone interromper, ou se faltar
 * memória no teclado, a próxima tentativa (do teclado ou do app) não baixa de novo.
 */
+ (NSURL *)sourceDir {
  return [self folder:@"smart-video-src" under:[self groupCaches] keepingFor:24 * 60 * 60];
}

+ (nullable NSURL *)keptSourceForURL:(NSURL *)remote {
  return [self keptSourceForKey:[self keyForURL:remote]];
}

+ (nullable NSURL *)keptSourceForKey:(NSString *)key {
  NSURL *dir = [self sourceDir];
  for (NSString *name in [[NSFileManager defaultManager] contentsOfDirectoryAtPath:dir.path error:nil]) {
    if ([name.stringByDeletingPathExtension isEqualToString:key]) return [dir URLByAppendingPathComponent:name];
  }
  return nil;
}

+ (NSURL *)keepSource:(NSURL *)file key:(NSString *)key {
  NSURL *kept = [[self sourceDir] URLByAppendingPathComponent:[key stringByAppendingPathExtension:file.pathExtension]];
  if ([kept.path isEqualToString:file.path]) return file;
  KeyconVideoRemove(kept);
  if (![[NSFileManager defaultManager] moveItemAtURL:file toURL:kept error:nil]) return file;
  [self trimSources];
  return kept;
}

/** Os vídeos que esperam outra tentativa não podem encher o iPhone. */
+ (void)trimSources {
  NSArray<NSURL *> *files = [self oldestFirst:[self sourceDir]];
  long long total = 0;
  for (NSURL *file in files) total += KeyconVideoFileSize(file);
  for (NSURL *file in files) {
    if (total <= kSourceBudget) return;
    if ([self isRunning:file.lastPathComponent.stringByDeletingPathExtension]) continue;
    total -= KeyconVideoFileSize(file);
    KeyconVideoRemove(file);
  }
}

/**
 * O que dá para continuar de um download interrompido. Fica na pasta temporária, junto da
 * parte já baixada: só serve para o processo (app ou teclado) que começou o download.
 */
+ (NSURL *)partDir {
  return [self folder:@"smart-video-part" under:[self temp] keepingFor:24 * 60 * 60];
}

+ (NSURL *)partFile:(NSURL *)remote {
  return [[self partDir] URLByAppendingPathComponent:[self keyForURL:remote]];
}

+ (void)keepPart:(nullable NSData *)part forURL:(NSURL *)remote {
  if (part.length) [part writeToURL:[self partFile:remote] atomically:YES];
}

+ (nullable NSData *)takePartForURL:(NSURL *)remote {
  NSURL *file = [self partFile:remote];
  NSData *part = [NSData dataWithContentsOfURL:file];
  KeyconVideoRemove(file);
  return part.length ? part : nil;
}

+ (BOOL)connectionFell:(nullable NSError *)error {
  if (![error.domain isEqualToString:NSURLErrorDomain]) return NO;
  switch (error.code) {
    case NSURLErrorCancelled:
    case NSURLErrorTimedOut:
    case NSURLErrorCannotFindHost:
    case NSURLErrorCannotConnectToHost:
    case NSURLErrorNetworkConnectionLost:
    case NSURLErrorDNSLookupFailed:
    case NSURLErrorNotConnectedToInternet:
    case NSURLErrorInternationalRoamingOff:
    case NSURLErrorCallIsActive:
    case NSURLErrorDataNotAllowed:
    case NSURLErrorSecureConnectionFailed:
      return YES;
    default:
      return NO;
  }
}

/**
 * O pedaço já baixado é do iPhone e fica solto na pasta temporária. Ele não sai nem com o download
 * cancelado; o nome dele está nos dados da retomada.
 */
+ (void)discard:(NSURLSessionDownloadTask *)download {
  [download cancelByProducingResumeData:^(NSData *part) {
    [KeyconSmartVideo dropPart:part];
  }];
}

+ (void)dropPart:(nullable NSData *)part {
  for (NSString *name in [self piecesOf:part]) KeyconVideoRemove([[self temp] URLByAppendingPathComponent:name]);
}

+ (void)dropDownloadForURL:(NSURL *)remote {
  [self dropPart:[self takePartForURL:remote]];
  KeyconVideoRemove([self keptSourceForURL:remote]);
}

/** Quanto um download interrompido deste arquivo já deixou no disco. */
+ (long long)partBytesForURL:(NSURL *)remote {
  long long total = 0;
  for (NSString *name in [self piecesOf:[NSData dataWithContentsOfURL:[self partFile:remote]]]) {
    total += KeyconVideoFileSize([[self temp] URLByAppendingPathComponent:name]);
  }
  return total;
}

+ (NSSet<NSString *> *)piecesOf:(nullable NSData *)part {
  NSMutableSet<NSString *> *names = [NSMutableSet set];
  NSDictionary *info = part ? [NSPropertyListSerialization propertyListWithData:part options:NSPropertyListImmutable format:nil error:nil] : nil;
  if (![info isKindOfClass:[NSDictionary class]] || ![info[@"$objects"] isKindOfClass:[NSArray class]]) return names;
  for (NSString *name in info[@"$objects"]) {
    if ([name isKindOfClass:[NSString class]] && [name hasPrefix:kPartPrefix]) [names addObject:name.lastPathComponent];
  }
  return names;
}

/** Tira os pedaços que nenhum download espera. Num em andamento chegam dados o tempo todo: o parado é sobra. */
+ (void)dropLooseParts {
  [self dropPartsIdleFor:2 * 60];
}

+ (void)dropStrandedParts {
  @synchronized(self) {
    // Com outro download no app, não dá para saber qual é o dele: fica para a próxima limpeza
    if (gDownload || gShareDownloads > 0) return;
  }
  [self dropPartsIdleFor:0];
}

+ (void)countShareDownload:(NSInteger)change {
  @synchronized(self) {
    gShareDownloads += change;
  }
}

+ (void)dropPartsIdleFor:(NSTimeInterval)seconds {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *folder = [self partDir];
  NSMutableSet<NSString *> *waiting = [NSMutableSet set];
  for (NSString *name in [fm contentsOfDirectoryAtPath:folder.path error:nil]) {
    NSSet<NSString *> *pieces = [self piecesOf:[NSData dataWithContentsOfURL:[folder URLByAppendingPathComponent:name]]];
    // Sem saber qual é o pedaço deste, não apaga nenhum
    if (!pieces.count) return;
    [waiting unionSet:pieces];
  }
  for (NSString *name in [fm contentsOfDirectoryAtPath:[self temp].path error:nil]) {
    if (![name hasPrefix:kPartPrefix] || [waiting containsObject:name]) continue;
    NSURL *file = [[self temp] URLByAppendingPathComponent:name];
    NSDate *date = [fm attributesOfItemAtPath:file.path error:nil].fileModificationDate;
    if (date && -date.timeIntervalSinceNow >= seconds) KeyconVideoRemove(file);
  }
}

/**
 * Cabe no iPhone, com folga? Dos `bytes`, o que um download interrompido de `remote` já deixou no
 * disco não conta de novo. `makeRoom`: com pouco espaço, os vídeos que esperam outra tentativa dão
 * lugar, e o pedaço deste só se nem assim couber.
 */
+ (BOOL)hasSpaceFor:(long long)bytes resuming:(nullable NSURL *)remote makeRoom:(BOOL)makeRoom {
  long long had = remote ? MIN(bytes, [self partBytesForURL:remote]) : 0;
  if ([self fits:bytes having:had]) return YES;
  if (!makeRoom) return NO;
  if (had > 0) {
    [self dropKeptSourcesExceptPart:[self partFile:remote]];
    if ([self fits:bytes having:had]) return YES;
  }
  [self dropKeptSources];
  return [self fits:bytes having:0];
}

/**
 * O iPhone marca o pedaço de um download parado como "pode ser limpo", e algum tempo depois passa a
 * somá-lo ao espaço que diz ter: nessa medida ele não pode ser descontado outra vez. No espaço livre
 * de verdade, pode.
 */
+ (BOOL)fits:(long long)bytes having:(long long)had {
  long long margin = 100 * kMB;
  return [self freeBytes:YES] > bytes + margin || (had > 0 && [self freeBytes:NO] > bytes - had + margin);
}

/** `cleanable`: com o que o iPhone limpa sozinho quando precisa. */
+ (long long)freeBytes:(BOOL)cleanable {
  NSNumber *free = nil;
  [[self temp] getResourceValue:&free
                         forKey:cleanable ? NSURLVolumeAvailableCapacityForImportantUsageKey : NSURLVolumeAvailableCapacityKey
                          error:nil];
  if (free.longLongValue > 0) return free.longLongValue;
  // Sem a medida, tenta assim mesmo: a gravação avisa se faltar espaço
  return cleanable ? LLONG_MAX : 0;
}

+ (void)dropKeptSources {
  [self dropKeptSourcesExceptPart:nil];
}

+ (void)dropKeptSourcesExceptPart:(nullable NSURL *)mine {
  for (NSURL *file in [self oldestFirst:[self sourceDir]]) {
    if (![self isRunning:file.lastPathComponent.stringByDeletingPathExtension]) KeyconVideoRemove(file);
  }
  // Os que pararam pela metade. O que já continuou não está mais nesta pasta (ver takePartForURL)
  NSURL *dir = [self partDir];
  for (NSString *name in [[NSFileManager defaultManager] contentsOfDirectoryAtPath:dir.path error:nil]) {
    if ([name isEqualToString:mine.lastPathComponent]) continue;
    NSURL *file = [dir URLByAppendingPathComponent:name];
    [self dropPart:[NSData dataWithContentsOfURL:file]];
    KeyconVideoRemove(file);
  }
}

#pragma mark - Cache das versões prontas

/**
 * O mesmo arquivo tem sempre a mesma chave. A assinatura do link (R2, Supabase) muda quando ele é
 * renovado, e fica de fora; outro parâmetro pode dizer qual é o arquivo (Drive: "?id=").
 */
+ (NSString *)keyForURL:(NSURL *)url {
  NSString *query = url.query ?: @"";
  if ([query containsString:@"X-Amz-"] || [query containsString:@"token="]) query = @"";
  NSString *base = [@[ url.host.lowercaseString ?: @"", url.path ?: @"", query.length ? @"?" : @"", query ] componentsJoinedByString:@""];
  NSData *data = [base dataUsingEncoding:NSUTF8StringEncoding];
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, hash);
  NSMutableString *hex = [NSMutableString string];
  for (int i = 0; i < 20; i++) [hex appendFormat:@"%02x", hash[i]];
  return hex;
}

/** <chave>.mp4 (o vídeo), .json (o que ele é), .mark (marca do teclado). */
+ (NSURL *)file:(NSString *)key ext:(NSString *)ext {
  return [[self cacheDir] URLByAppendingPathComponent:[key stringByAppendingPathExtension:ext]];
}

/** O que é a versão guardada: { ext, optimized, limit, reduced }. nil = não tem, ou não serve para o limite de agora. */
+ (nullable NSDictionary *)recordForKey:(NSString *)key {
  NSData *json = [NSData dataWithContentsOfURL:[self file:key ext:@"json"]];
  NSDictionary *record = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
  if (![record isKindOfClass:[NSDictionary class]] || ![record[@"ext"] isKindOfClass:[NSString class]]) return nil;
  long long size = KeyconVideoFileSize([self file:key ext:record[@"ext"]]);
  long long limit = [self pasteLimitBytes];
  // Otimizado para outro limite: refaz (limite maior = mais qualidade; menor = precisa caber)
  BOOL valid = [record[@"optimized"] boolValue] ? [record[@"limit"] longLongValue] == limit : size <= limit;
  return size > 0 && valid ? record : nil;
}

+ (nullable NSURL *)readyFileForKey:(NSString *)key {
  NSDictionary *record = [self recordForKey:key];
  return record ? [self file:key ext:record[@"ext"]] : nil;
}

/** A versão pronta que serve para quem pede: a que o teclado fez menor (faltou memória), o app refaz. */
+ (nullable NSURL *)finishedFileForKey:(NSString *)key lowMemory:(BOOL)lowMemory {
  return lowMemory || ![[self recordForKey:key][@"reduced"] boolValue] ? [self readyFileForKey:key] : nil;
}

+ (nullable NSURL *)readyFileForURL:(NSURL *)remote {
  NSURL *file = [self readyFileForKey:[self keyForURL:remote]];
  // Usado agora: é dos últimos a sair do cache
  if (file) [[NSFileManager defaultManager] setAttributes:@{NSFileModificationDate : [NSDate date]} ofItemAtPath:file.path error:nil];
  return file;
}

+ (void)removeReady:(NSString *)key {
  for (NSString *ext in @[ @"json", @"mp4", @"mov" ]) KeyconVideoRemove([self file:key ext:ext]);
}

/** Guarda a versão pronta. nil = não coube no aparelho. */
+ (nullable NSURL *)store:(NSURL *)file key:(NSString *)key info:(NSDictionary *)info move:(BOOL)move {
  NSFileManager *fm = [NSFileManager defaultManager];
  // Sem o registro a versão não vale: ele sai antes, e só volta com o vídeo novo no lugar
  KeyconVideoRemove([self file:key ext:@"json"]);
  // O M4V já conferido é um MP4 com outro nome: vai com o nome que mais apps colam
  NSString *ext = [file.pathExtension.lowercaseString isEqualToString:@"mov"] ? @"mov" : @"mp4";
  NSURL *target = [self file:key ext:ext], *from = file;
  if (!move) {
    from = [self scratchFile];
    if (![fm copyItemAtURL:file toURL:from error:nil]) return nil;
  }
  // rename troca o arquivo de uma vez: o app e o teclado podem guardar o mesmo vídeo no mesmo instante
  if (rename(from.fileSystemRepresentation, target.fileSystemRepresentation) != 0 && ![fm moveItemAtURL:from toURL:target error:nil]) {
    if (!move) KeyconVideoRemove(from);
    return nil;
  }
  KeyconVideoRemove([self file:key ext:[ext isEqualToString:@"mp4"] ? @"mov" : @"mp4"]);
  [fm setAttributes:@{NSFileModificationDate : [NSDate date]} ofItemAtPath:target.path error:nil];
  NSDictionary *record = @{
    @"ext" : ext,
    @"optimized" : info[@"optimized"] ?: @NO,
    @"limit" : info[@"limit"] ?: @([self pasteLimitBytes]),
    @"reduced" : info[@"reduced"] ?: @NO,
  };
  if (![[NSJSONSerialization dataWithJSONObject:record options:0 error:nil] writeToURL:[self file:key ext:@"json"] atomically:YES]) {
    KeyconVideoRemove(target);
    return nil;
  }
  KeyconVideoRemove([self file:key ext:@"mark"]);
  [self trimKeeping:target.lastPathComponent];
  return target;
}

/** Os arquivos de uma pasta, do usado há mais tempo para o mais recente. */
+ (NSArray<NSURL *> *)oldestFirst:(NSURL *)dir {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSMutableDictionary<NSURL *, NSDate *> *dates = [NSMutableDictionary dictionary];
  for (NSString *name in [fm contentsOfDirectoryAtPath:dir.path error:nil]) {
    NSURL *file = [dir URLByAppendingPathComponent:name];
    dates[file] = [fm attributesOfItemAtPath:file.path error:nil].fileModificationDate ?: [NSDate distantPast];
  }
  return [dates keysSortedByValueUsingSelector:@selector(compare:)];
}

/** As versões prontas (sem os registros e as marcas). */
+ (NSArray<NSURL *> *)cachedVideos {
  NSPredicate *video = [NSPredicate predicateWithBlock:^BOOL(NSURL *file, NSDictionary *_) {
    return [@[ @"mp4", @"mov" ] containsObject:file.pathExtension];
  }];
  return [[self oldestFirst:[self cacheDir]] filteredArrayUsingPredicate:video];
}

+ (void)trimKeeping:(NSString *)keep {
  NSArray<NSURL *> *videos = [self cachedVideos];
  long long total = 0;
  for (NSURL *file in videos) total += KeyconVideoFileSize(file);
  for (NSURL *file in videos) {
    if (total <= kCacheBudget) return;
    if ([file.lastPathComponent isEqualToString:keep]) continue;
    total -= KeyconVideoFileSize(file);
    [self removeReady:file.lastPathComponent.stringByDeletingPathExtension];
  }
}

#pragma mark - Em andamento

/** Chave do vídeo → preparações pedidas (o app não baixa de novo um vídeo que já está convertendo). */
+ (NSMutableDictionary<NSString *, NSMutableArray<KeyconVideoRun *> *> *)running {
  static NSMutableDictionary *running;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    running = [NSMutableDictionary dictionary];
  });
  return running;
}

+ (void)start:(KeyconVideoRun *)run key:(NSString *)key {
  NSMutableDictionary *running = [self running];
  @synchronized(running) {
    if (!running[key]) running[key] = [NSMutableArray array];
    [running[key] addObject:run];
  }
}

+ (void)finish:(KeyconVideoRun *)run key:(NSString *)key {
  NSMutableDictionary<NSString *, NSMutableArray<KeyconVideoRun *> *> *running = [self running];
  @synchronized(running) {
    [running[key] removeObject:run];
    if (!running[key].count) [running removeObjectForKey:key];
  }
}

/** nil = algum vídeo. */
+ (BOOL)isRunning:(nullable NSString *)key {
  NSMutableDictionary *running = [self running];
  @synchronized(running) {
    return key ? running[key] != nil : running.count > 0;
  }
}

+ (void)eachRun:(void (^)(NSString *key, KeyconVideoRun *run))visit {
  NSMutableDictionary<NSString *, NSMutableArray<KeyconVideoRun *> *> *running = [self running];
  @synchronized(running) {
    for (NSString *key in running) {
      for (KeyconVideoRun *run in running[key]) visit(key, run);
    }
  }
}

+ (void)cancelAll {
  [self eachRun:^(NSString *key, KeyconVideoRun *run) {
    run.cancelled = YES;
  }];
}

+ (void)interruptAll {
  [self eachRun:^(NSString *key, KeyconVideoRun *run) {
    run.expired = YES;
  }];
}

/**
 * Alguém está esperando outro vídeo (o que está sendo enviado, ou o que o teclado pediu): o antigo
 * que o app baixava ou preparava com calma para, e continua depois, de onde parou.
 */
+ (void)yieldToUrgent {
  [self eachRun:^(NSString *key, KeyconVideoRun *run) {
    if (run.background) run.expired = YES;
  }];
  NSURL *remote = nil;
  @synchronized(self) {
    if (gDownload) remote = gDownloadURL;
  }
  if (remote && ![self isWanted:[self keyForURL:remote]]) [self pauseDownload];
}

/** Para o download do app; o que já baixou vai para o disco, para continuar depois. */
+ (void)pauseDownload {
  NSURLSessionDownloadTask *download = nil;
  NSURL *remote = nil;
  @synchronized(self) {
    download = gDownload;
    remote = gDownloadURL;
  }
  if (!download) return;
  dispatch_semaphore_t saved = dispatch_semaphore_create(0);
  [download cancelByProducingResumeData:^(NSData *part) {
    [KeyconSmartVideo keepPart:part forURL:remote];
    dispatch_semaphore_signal(saved);
  }];
  // O iPhone pode estar para suspender o app. Fora da trava, que o fim do download também usa
  dispatch_semaphore_wait(saved, dispatch_time(DISPATCH_TIME_NOW, 2 * NSEC_PER_SEC));
}

/** Pede ao iPhone uns segundos a mais se a pessoa trocar de app no meio; quando acabam, para direito. */
+ (void)keepAwakeDuring:(dispatch_block_t)work {
#if TARGET_OS_IPHONE
  dispatch_semaphore_t finished = dispatch_semaphore_create(0);
  __block BOOL held = NO;
  [[NSProcessInfo processInfo] performExpiringActivityWithReason:@"KEYCON: preparar o vídeo" usingBlock:^(BOOL expired) {
    // "expired" já na primeira chamada = o iPhone não deu o tempo a mais: segue sem ele
    if (expired) {
      // Todos: o próximo da fila começaria sem proteção, com o iPhone já parando tudo
      if (held) [self interruptAll];
      return;
    }
    held = YES;
    dispatch_semaphore_wait(finished, DISPATCH_TIME_FOREVER);
  }];
  work();
  dispatch_semaphore_signal(finished);
#else
  work();
#endif
}

#pragma mark - Memória

/** Quanto este processo ainda pode usar. O simulador não diz (responde 0), e lá não há limite. */
+ (long long)freeMemory {
#if TARGET_OS_SIMULATOR
  return 1024 * kMB;
#else
  return (long long)os_proc_available_memory();
#endif
}

/**
 * A memória da tentativa anterior leva um instante para voltar: espera até 1 s. Se o envio parar
 * nesse meio-tempo, segue: a tentativa seguinte para na hora, com o motivo certo.
 */
+ (BOOL)waitForMemory:(long long)enough run:(KeyconVideoRun *)run {
  for (int i = 0; i < 10; i++) {
    if (run.stopError || [self freeMemory] >= enough) return YES;
    [NSThread sleepForTimeInterval:0.1];
  }
  return NO;
}

#pragma mark - Marca do teclado (<chave>.mark)

// O iPhone fecha sem avisar o teclado que passa da memória. Enquanto converte, o teclado
// deixa anotada a resolução; se a anotação sobrou, ele foi fechado no meio: na próxima vez
// tenta 480p e, se já era 480p, só o app prepara (e começa pelos vídeos com esta marca).
// Quando a pessoa só troca de app, a conversão para direito e a marca sai.

+ (void)mark:(NSString *)key side:(NSInteger)side {
  [@(side).stringValue writeToURL:[self file:key ext:@"mark"] atomically:NO encoding:NSUTF8StringEncoding error:nil];
}

/// A tentativa parou direito: a marca dela sai. A da resolução em que a memória não deu (`failed`)
/// volta: senão o teclado tentaria de novo a mesma e o iPhone o fecharia outra vez.
+ (void)unmark:(NSString *)key before:(NSInteger)failed {
  if (failed > 0) [self mark:key side:failed];
  else KeyconVideoRemove([self file:key ext:@"mark"]);
}

/** A resolução em que a memória do teclado não deu, nas últimas 24 h (0 = nenhuma). */
+ (NSInteger)sideThatFailed:(NSString *)key {
  NSURL *file = [self file:key ext:@"mark"];
  NSString *text = [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil];
  NSDate *date = [[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:nil].fileModificationDate;
  return date && -date.timeIntervalSinceNow > 24 * 60 * 60 ? 0 : text.integerValue;
}

/**
 * O teclado pediu este vídeo ao app: não teve memória nem em 480p, ou parou no meio e o vídeo baixado
 * ainda espera. Depois de Cancelar não é mais um pedido, e o app não gasta os dados do celular com ele.
 */
+ (BOOL)isWanted:(NSString *)key {
  NSInteger failed = [self sideThatFailed:key];
  return failed > 0 && (failed <= 480 || [self keptSourceForKey:key] != nil);
}

+ (nullable NSError *)blockedErrorForURL:(NSURL *)remote {
  NSString *key = [self keyForURL:remote];
  NSInteger failed = [self sideThatFailed:key];
  return failed > 0 && failed <= 480 && ![self recordForKey:key] ? KeyconVideoMakeError(KeyconVideoErrorMemory) : nil;
}

+ (NSError *)leaveToAppForURL:(NSURL *)remote {
  [self mark:[self keyForURL:remote] side:480];
  [self report:@{@"step" : @"refused"}];
  return KeyconVideoMakeError(KeyconVideoErrorMemory);
}

+ (BOOL)encoderWorks {
  return gEncoderWorks;
}

/** Existe enquanto o teclado converte, com a chave do vídeo. Sobrou no disco = o iPhone fechou o teclado no meio. */
+ (NSURL *)unfinishedFile {
  return [[self cacheDir] URLByAppendingPathComponent:@"unfinished"];
}

+ (nullable NSString *)takeUnfinished {
  if ([self isRunning:nil]) return nil;
  NSURL *file = [self unfinishedFile];
  NSString *key = [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil];
  NSDate *date = [[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:nil].fileModificationDate;
  KeyconVideoRemove(file);
  if (!key.length || !date) return nil;
  NSInteger failed = [self sideThatFailed:key];
  [self report:@{@"step" : @"closed", @"side" : @(failed)}];
  // Só o que acabou de acontecer: um aviso velho confunde
  if (-date.timeIntervalSinceNow > 15 * 60 || [self recordForKey:key]) return nil;
  if (failed > 0 && failed <= 480) return @"memory";
  return [self keptSourceForKey:key] ? @"again" : nil;
}

#pragma mark - Relatório dos testes

// Os últimos passos (preparar e copiar), só com números: tamanho, formato, tempo e memória.
// Serve para achar, num iPhone de verdade, até onde vai cada tamanho (a pessoa envia pelo app).

+ (NSURL *)reportFile {
  return [[self groupCaches] URLByAppendingPathComponent:@"smart-video-report.json"];
}

+ (NSArray *)reportEntries {
  NSData *json = [NSData dataWithContentsOfURL:[self reportFile]];
  NSArray *entries = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
  return [entries isKindOfClass:[NSArray class]] ? entries : @[];
}

+ (void)report:(NSDictionary<NSString *, id> *)entry {
  NSMutableDictionary *stamped = [entry mutableCopy];
  stamped[@"at"] = @(round([NSDate date].timeIntervalSince1970 * 1000));
  @synchronized(self) {
    NSArray *entries = [[self reportEntries] arrayByAddingObject:stamped];
    if (entries.count > 40) entries = [entries subarrayWithRange:NSMakeRange(entries.count - 40, 40)];
    if (![NSJSONSerialization isValidJSONObject:entries]) return;
    [[NSJSONSerialization dataWithJSONObject:entries options:0 error:nil] writeToURL:[self reportFile] atomically:YES];
  }
}

#pragma mark - Preparação

/** Gera a versão otimizada em `output`, conferindo o tamanho REAL e refazendo se passou. */
+ (nullable NSDictionary *)optimize:(NSURL *)input
                                 to:(NSURL *)output
                             source:(NSDictionary *)source
                                key:(NSString *)key
                          lowMemory:(BOOL)lowMemory
                                run:(KeyconVideoRun *)run
                           progress:(nullable KeyconVideoProgress)progress
                              stats:(NSMutableDictionary *)stats
                              error:(NSError **)error {
  long long limit = [self pasteLimitBytes];
  if (![self hasSpaceFor:limit resuming:nil makeRoom:YES]) {
    *error = KeyconVideoMakeError(KeyconVideoErrorNoSpace);
    return nil;
  }
  NSInteger maxShort = 1080, failed = 0;
  long long atStart = lowMemory ? [self freeMemory] : LLONG_MAX;
  if (lowMemory) {
    failed = [self sideThatFailed:key];
    if (atStart < kMemoryStop) [self mark:key side:(failed = 480)];
    if (failed > 0 && failed <= 480) {
      *error = KeyconVideoMakeError(KeyconVideoErrorMemory);
      return nil;
    }
    [key writeToURL:[self unfinishedFile] atomically:NO encoding:NSUTF8StringEncoding error:nil];
    maxShort = failed || atStart < kMemoryFor720 ? 480 : 720;
  }

  __block double reported = -1;
  __block long long lowest = LLONG_MAX, before = atStart, drop = 0;
  KeyconVideoFrame onFrame = ^NSError *(double fraction) {
    if (progress && fraction - reported >= 0.02) {
      reported = fraction;
      progress(fraction);
    }
    if (!lowMemory) return nil;
    long long available = [self freeMemory];
    if (available < lowest) {
      lowest = available;
      stats[@"minFreeMB"] = @(available / kMB);
    }
    // A maior queda de um quadro para o outro diz se a parada (kMemoryStop) vem a tempo
    if (before - available > drop) {
      drop = before - available;
      stats[@"maxDropMB"] = @(drop / kMB);
    }
    before = available;
    return available < kMemoryStop ? KeyconVideoMakeError(KeyconVideoErrorMemory) : nil;
  };

  double ceiling = DBL_MAX;
  NSDictionary *best = nil;
  for (int attempt = 1; attempt <= kMaxAttempts; attempt++) {
    if (lowMemory && attempt > 1 && ![self waitForMemory:MIN(kMemoryTight, atStart / 4 * 3) run:run]) {
      // Fica com a versão que só passou um pouco do limite; sem ela, o app prepara
      if (best) break;
      [self mark:key side:480];
      *error = KeyconVideoMakeError(KeyconVideoErrorMemory);
      return nil;
    }
    KeyconVideoPlan plan = [KeyconVideoEncoder planFor:source target:limit ceiling:ceiling maxShort:maxShort];
    NSInteger side = MIN(plan.width, plan.height);
    stats[@"attempts"] = @(attempt);
    reported = -1;
    if (lowMemory) [self mark:key side:side];
    NSError *failure = nil;
    NSDate *began = [NSDate date];
    // Cada tentativa solta o que usou antes de a próxima começar
    @autoreleasepool {
      failure = [KeyconVideoEncoder encode:input
                                        to:output
                                      plan:plan
                                  duration:[source[@"duration"] doubleValue]
                                       run:run
                                   onFrame:onFrame];
    }
    // O codificador que o iPhone recusa para logo no começo
    if (!failure || -began.timeIntervalSinceNow > 3) gEncoderWorks = YES;
    if (failure) {
      BOOL memory = KeyconVideoIsError(failure, KeyconVideoErrorMemory);
      // Pesado demais nesta resolução: tenta uma menor antes de desistir
      if ((memory || KeyconVideoIsError(failure, KeyconVideoErrorFailed)) && side > 480 && attempt < kMaxAttempts) {
        maxShort = side > 720 ? 720 : 480;
        if (memory) failed = side;
        best = nil;  // a versão anterior já saiu do disco
        continue;
      }
      // Sem memória nem na menor: fica a marca, e o app prepara este vídeo primeiro
      if (memory) [self mark:key side:480];
      else if (lowMemory) [self unmark:key before:failed];
      *error = failure;
      return nil;
    }
    NSDictionary *result = [KeyconVideoEncoder analyze:output];
    if (![KeyconVideoEncoder isIntact:result source:source]) {
      KeyconVideoRemove(output);
      if (lowMemory) [self unmark:key before:failed];
      *error = KeyconVideoMakeError(KeyconVideoErrorFailed);
      return nil;
    }
    best = result;
    long long size = [result[@"size"] longLongValue];
    // Coube, ou já está na menor qualidade aceitável (vídeo muito longo)
    if (size <= limit || plan.videoBps <= [KeyconVideoEncoder minVideoBps]) break;
    // Pede menos, na proporção do que passou. Saiu muito mais do que o pedido = tem detalhe demais
    // para esta resolução (mar, folhas, chuva): numa menor, a mesma imagem cabe sem virar blocos
    double asked = (plan.videoBps + plan.audioBps) / 8 * MAX(1.0, [source[@"duration"] doubleValue]);
    if (size > asked * 1.5 && side > 480) maxShort = side > 720 ? 720 : 480;
    ceiling = plan.videoBps * 0.95 * (double)limit / (double)size;
  }
  NSMutableDictionary *info = [best mutableCopy];
  info[@"optimized"] = @YES;
  info[@"limit"] = @(limit);
  info[@"overLimit"] = @([best[@"size"] longLongValue] > limit);
  // Com a pouca memória do teclado, saiu menor do que caberia no limite: o app refaz quando puder
  KeyconVideoPlan full = [KeyconVideoEncoder planFor:source target:limit ceiling:DBL_MAX maxShort:1080];
  NSInteger made = MIN([best[@"width"] integerValue], [best[@"height"] integerValue]);
  info[@"reduced"] = @(lowMemory && made < MIN(full.width, full.height));
  return info;
}

/** O trabalho da `prepareFile`, já na fila. Devolve o arquivo pronto ou nil com o motivo. */
+ (nullable NSURL *)prepareNow:(NSURL *)file
                           key:(NSString *)key
                       consume:(BOOL)consume
                     lowMemory:(BOOL)lowMemory
                           run:(KeyconVideoRun *)run
                      progress:(nullable KeyconVideoProgress)progress
                          info:(NSDictionary **)info
                         error:(NSError **)error {
  // Cancelado enquanto esperava a vez
  if (run.stopError) {
    *error = run.stopError;
    return nil;
  }
  // Outro pedido pode ter preparado o mesmo vídeo enquanto este esperava
  NSURL *done = [self finishedFileForKey:key lowMemory:lowMemory];
  if (done) {
    *info = [KeyconVideoEncoder analyze:done];
    return done;
  }

  long long limit = [self pasteLimitBytes];
  NSDate *start = [NSDate date];
  NSDictionary *source = [KeyconVideoEncoder analyze:file];
  NSMutableDictionary *entry = [@{@"step" : lowMemory ? @"keyboard" : @"app", @"source" : source, @"limitMB" : @(limit / kMB)} mutableCopy];
  NSURL *ready = nil;
  BOOL serves = [KeyconVideoEncoder isReady:source limit:limit];
  // Com um som que o iPhone não lê, só vai como está: a versão otimizada sairia muda
  BOOL converts = [source[@"readable"] boolValue] && ![source[@"hiddenAudio"] boolValue];
  if (!serves && !converts) *error = KeyconVideoMakeError(KeyconVideoErrorUnreadable);
  // Já serve: vai como está, sem perder qualidade
  if (serves) ready = [self storeAsIs:file key:key source:source consume:consume info:info];
  if (!ready && converts) {
    NSURL *output = [self scratchFile];
    NSDictionary *made = [self optimize:file to:output source:source key:key lowMemory:lowMemory run:run progress:progress stats:entry error:error];
    if (made) {
      *info = made;
      ready = [self store:output key:key info:made move:YES];
    }
    if (!ready) KeyconVideoRemove(output);
  }
  // O MOV que já serve e não virou MP4 de jeito nenhum: vai como MOV, que a maioria dos apps cola
  if (!ready && serves && !run.stopError) {
    *info = source;
    ready = [self store:file key:key info:source move:consume];
  }
  // O app e o teclado podem preparar o mesmo vídeo ao mesmo tempo (a pessoa acabou de trocar de
  // um para o outro): vale a versão que o outro deixou
  if (!ready && !run.cancelled) {
    ready = [self finishedFileForKey:key lowMemory:lowMemory];
    if (ready) *info = [KeyconVideoEncoder analyze:ready];
    // O outro terminou primeiro e levou o arquivo baixado: não é defeito do vídeo
    else if (![[NSFileManager defaultManager] fileExistsAtPath:file.path]) *error = KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  }
  if (ready) {
    entry[@"result"] = *info;
    *error = nil;
  } else {
    if (!*error) *error = KeyconVideoMakeError(KeyconVideoErrorNoSpace);
    entry[@"error"] = @((*error).code);
    entry[@"cause"] = KeyconVideoCauseOf(*error);
  }
  entry[@"seconds"] = @(round(-start.timeIntervalSinceNow * 10) / 10);
  [self report:entry];
  return ready;
}

/** O vídeo que já serve. nil = o MOV não virou MP4 (ou não coube no aparelho). */
+ (nullable NSURL *)storeAsIs:(NSURL *)file key:(NSString *)key source:(NSDictionary *)source consume:(BOOL)consume info:(NSDictionary **)info {
  if ([source[@"container"] isEqualToString:@"mov"] && ![source[@"hiddenAudio"] boolValue]) {
    NSURL *mp4 = [self scratchFile];
    if ([KeyconVideoEncoder repack:file to:mp4]) {
      NSDictionary *packed = [KeyconVideoEncoder analyze:mp4];
      if ([KeyconVideoEncoder isReady:packed limit:[self pasteLimitBytes]] && [KeyconVideoEncoder isIntact:packed source:source]) {
        *info = packed;
        NSURL *ready = [self store:mp4 key:key info:packed move:YES];
        if (ready) return ready;
      }
      KeyconVideoRemove(mp4);
    }
    return nil;
  }
  *info = source;
  return [self store:file key:key info:source move:consume];
}

+ (void)prepareFile:(NSURL *)file
             remote:(NSURL *)remote
            consume:(BOOL)consume
          lowMemory:(BOOL)lowMemory
           progress:(nullable KeyconVideoProgress)progress
         completion:(KeyconVideoReady)completion {
  NSString *key = [self keyForURL:remote];
  KeyconVideoRun *run = [KeyconVideoRun new];
  // Um vídeo antigo do Locker, que o app deixa pronto com calma (ver `yieldToUrgent`)
  run.background = consume && !lowMemory && ![self isWanted:key];
  [self start:run key:key];
  NSURL *source = consume ? [self keepSource:file key:key] : file;
  dispatch_async([self workQueue], ^{
    @autoreleasepool {
      __block NSURL *ready = nil;
      __block NSDictionary *info = nil;
      __block NSError *error = nil;
      [self keepAwakeDuring:^{
        // As variáveis __block não podem ir direto por referência: passam por estas
        NSDictionary *made = nil;
        NSError *why = nil;
        @try {
          ready = [self prepareNow:source key:key consume:consume lowMemory:lowMemory run:run progress:progress info:&made error:&why];
        } @catch (NSException *e) {
          NSLog(@"[KeyconSmartVideo] %@", e);
        }
        info = made;
        error = why;
      }];
      if (lowMemory) KeyconVideoRemove([self unfinishedFile]);
      // Interrompido ou sem memória: o vídeo baixado fica para a próxima tentativa, daqui ou do app
      BOOL again = KeyconVideoIsError(error, KeyconVideoErrorInterrupted) || KeyconVideoIsError(error, KeyconVideoErrorMemory);
      if (consume && !again) KeyconVideoRemove(source);
      // Nem o app conseguiu: a marca sai, senão o teclado mandaria abrir o app para sempre
      BOOL hopeless = KeyconVideoIsError(error, KeyconVideoErrorFailed) || KeyconVideoIsError(error, KeyconVideoErrorUnreadable);
      if (!lowMemory && hopeless) KeyconVideoRemove([self file:key ext:@"mark"]);
      [self finish:run key:key];
      completion(ready, ready ? info : nil, ready ? nil : error ?: KeyconVideoMakeError(KeyconVideoErrorFailed));
    }
  });
}

#pragma mark - API JS (src/native/SmartVideo.ts)

/**
 * O JS recebe { size, optimized, overLimit }; { interrupted: true } = parou no meio (a pessoa
 * saiu do app, desistiu, ou o vídeo cedeu a vez a outro); null = não dá agora (sem Wi-Fi, pouca
 * bateria). O código do erro: E_SPACE (falta espaço), E_HTTP (o link não abre) ou E_VIDEO (o
 * iPhone não consegue preparar este).
 */
+ (KeyconVideoReady)answer:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  return ^(NSURL *ready, NSDictionary *info, NSError *error) {
    if (ready) {
      resolve(@{
        @"size" : info[@"size"] ?: @0,
        @"optimized" : info[@"optimized"] ?: @NO,
        @"overLimit" : info[@"overLimit"] ?: @NO,
      });
    } else if (KeyconVideoIsError(error, KeyconVideoErrorInterrupted) || KeyconVideoIsError(error, KeyconVideoErrorCancelled)) {
      resolve(@{@"interrupted" : @YES});
    } else {
      reject(KeyconVideoIsError(error, KeyconVideoErrorNoSpace) ? @"E_SPACE" : @"E_VIDEO", error.localizedDescription, error);
    }
  };
}

RCT_EXPORT_METHOD(getConfig:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@{
    @"limitMB" : @([KeyconSmartVideo pasteLimitBytes] / kMB),
    @"defaultLimitMB" : @(kDefaultLimitMB),
    @"copyMode" : [KeyconSmartVideo copyMode],
  });
}

RCT_EXPORT_METHOD(setConfig:(double)limitMB
                  copyMode:(NSString *)copyMode
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [KeyconSmartVideo defaults];
  long long before = [KeyconSmartVideo pasteLimitBytes];
  // O padrão não fica gravado: se uma versão nova mudar o padrão, vale o novo
  if ((NSInteger)limitMB == kDefaultLimitMB) [defaults removeObjectForKey:kLimitKey];
  else [defaults setInteger:(NSInteger)limitMB forKey:kLimitKey];
  [defaults setObject:copyMode forKey:kModeKey];
  // Outro limite: o vídeo que o teclado não conseguiu preparar pode caber como está
  if ([KeyconSmartVideo pasteLimitBytes] != before) {
    for (NSURL *file in [KeyconSmartVideo oldestFirst:[KeyconSmartVideo cacheDir]]) {
      if ([file.pathExtension isEqualToString:@"mark"]) KeyconVideoRemove(file);
    }
  }
  resolve(@YES);
}

/** App: prepara um vídeo que está no iPhone, sem baixar. `remoteUrl` pode ser o provisório (ver `adopt`). */
RCT_EXPORT_METHOD(prepareLocal:(NSString *)uri
                  remoteUrl:(NSString *)remoteUrl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *file = [uri hasPrefix:@"/"] ? [NSURL fileURLWithPath:uri] : [NSURL URLWithString:uri];
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  if (!file.isFileURL || !remote) {
    resolve([NSNull null]);
    return;
  }
  [KeyconSmartVideo yieldToUrgent];
  [KeyconSmartVideo prepareFile:file
                         remote:remote
                        consume:NO
                      lowMemory:NO
                       progress:nil
                     completion:[KeyconSmartVideo answer:resolve reject:reject]];
}

/**
 * App: o vídeo que estava subindo chegou à nuvem. A versão preparada com o endereço provisório
 * passa para o definitivo (vazio = o envio não deu certo: descarta). false = não estava pronta.
 */
RCT_EXPORT_METHOD(adopt:(NSString *)pendingUrl
                  remoteUrl:(NSString *)remoteUrl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *pending = [NSURL URLWithString:pendingUrl], *remote = remoteUrl.length ? [NSURL URLWithString:remoteUrl] : nil;
  if (![pending.scheme isEqualToString:kPendingScheme]) {
    resolve(@NO);
    return;
  }
  NSString *key = [KeyconSmartVideo keyForURL:pending];
  // O envio não deu certo: nem termina de converter
  if (!remote) {
    [KeyconSmartVideo eachRun:^(NSString *each, KeyconVideoRun *run) {
      if ([each isEqualToString:key]) run.cancelled = YES;
    }];
  }
  // Na fila: espera a conversão dele terminar
  dispatch_async([KeyconSmartVideo workQueue], ^{
    NSURL *file = [KeyconSmartVideo readyFileForKey:key];
    NSDictionary *record = [KeyconSmartVideo recordForKey:key];
    NSURL *ready = file && remote ? [KeyconSmartVideo store:file key:[KeyconSmartVideo keyForURL:remote] info:record move:YES] : nil;
    [KeyconSmartVideo removeReady:key];
    resolve(@(ready != nil));
  });
}

/**
 * Como está cada vídeo: "ready" (pronto), "busy" (preparando agora), "wanted" (o teclado
 * tentou e não teve memória: é o primeiro da fila), "reduced" (o teclado fez menor do que
 * caberia: dá para refazer melhor) ou "missing".
 */
RCT_EXPORT_METHOD(states:(NSArray<NSString *> *)remoteUrls
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  // Antes do primeiro download desta abertura
  static dispatch_once_t swept;
  dispatch_once(&swept, ^{
    [KeyconSmartVideo dropLooseParts];
  });
  NSMutableArray<NSString *> *states = [NSMutableArray arrayWithCapacity:remoteUrls.count];
  for (NSString *url in remoteUrls) {
    NSURL *remote = [NSURL URLWithString:url];
    NSString *key = remote ? [KeyconSmartVideo keyForURL:remote] : @"";
    NSDictionary *record = remote ? [KeyconSmartVideo recordForKey:key] : nil;
    NSString *state = record ? @"reduced" : @"missing";
    if (record && ![record[@"reduced"] boolValue]) state = @"ready";
    else if ([KeyconSmartVideo isRunning:key]) state = @"busy";
    else if (remote && [KeyconSmartVideo isWanted:key]) state = @"wanted";
    [states addObject:state];
  }
  resolve(states);
}

/**
 * App: baixa um vídeo que já estava no Locker e prepara, para o teclado achar pronto. `urgent`
 * = o teclado pediu este e a pessoa espera: passa na frente dos outros, em qualquer internet;
 * senão, só no Wi-Fi, sem Pouca Energia e com o iPhone frio. O download interrompido continua
 * de onde parou na próxima vez. null = não deu agora; tenta outra hora.
 */
RCT_EXPORT_METHOD(prepareRemote:(NSString *)remoteUrl
                  size:(double)size
                  urgent:(BOOL)urgent
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  NSProcessInfo *process = [NSProcessInfo processInfo];
  BOOL tired = process.isLowPowerModeEnabled || process.thermalState >= NSProcessInfoThermalStateSerious;
  if (!remote || (tired && !urgent)) {
    resolve([NSNull null]);
    return;
  }
  if (urgent) [KeyconSmartVideo yieldToUrgent];
  KeyconVideoReady answer = [KeyconSmartVideo answer:resolve reject:reject];
  // Ficou pronto há pouco (o envio dele terminou agora): não baixa à toa
  NSURL *ready = [KeyconSmartVideo finishedFileForKey:[KeyconSmartVideo keyForURL:remote] lowMemory:NO];
  if (ready) {
    answer(ready, [KeyconVideoEncoder analyze:ready], nil);
    return;
  }
  gConverted = 0;
  NSInteger clears = gClears;
  void (^prepare)(NSURL *) = ^(NSURL *file) {
    [KeyconSmartVideo prepareFile:file
                           remote:remote
                          consume:YES
                        lowMemory:NO
                         progress:^(double fraction) {
                           gConverted = fraction;
                         }
                       completion:answer];
  };
  NSURL *kept = [KeyconSmartVideo keptSourceForURL:remote];
  if (kept) {
    prepare(kept);
    return;
  }
  // Um vídeo antigo, sem pressa, não tira do disco o que outro já baixou: se não cabe, é pulado
  if (![KeyconSmartVideo hasSpaceFor:(long long)size + [KeyconSmartVideo pasteLimitBytes] + 400 * kMB
                            resuming:remote
                            makeRoom:urgent]) {
    answer(nil, nil, KeyconVideoMakeError(KeyconVideoErrorNoSpace));
    return;
  }
  [KeyconSmartVideo download:remote anyNetwork:urgent completion:^(NSURL *file, NSInteger status, BOOL full) {
    if (file && clears != gClears) {
      // A pessoa apagou os vídeos prontos (ou saiu da conta) enquanto este baixava
      KeyconVideoRemove(file);
      resolve(@{@"interrupted" : @YES});
    } else if (file) {
      prepare(file);
    } else if (full) {
      answer(nil, nil, KeyconVideoMakeError(KeyconVideoErrorNoSpace));
    } else if (status >= 400) {
      // O link venceu ou o arquivo saiu da nuvem: não é a internet, segue para o próximo
      reject(@"E_HTTP", @"Não foi possível baixar o arquivo. Confira a internet.", nil);
    } else {
      resolve([NSNull null]);
    }
  }];
}

/** App: o vídeo que está sendo preparado agora. { phase: "download" | "optimize", progress: 0 a 1 } */
RCT_EXPORT_METHOD(getProgress:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURLSessionDownloadTask *download = nil;
  @synchronized([KeyconSmartVideo class]) {
    download = gDownload;
  }
  double expected = MAX(1.0, (double)download.countOfBytesExpectedToReceive);
  resolve(@{
    @"phase" : download ? @"download" : @"optimize",
    @"progress" : @(download ? MIN(1.0, download.countOfBytesReceived / expected) : gConverted),
  });
}

/**
 * Baixa para o disco, continuando de onde parou. Sem arquivo: `full` = o iPhone ficou sem espaço;
 * `status` = a resposta do servidor (0 = a internet caiu).
 */
+ (void)download:(NSURL *)remote
      anyNetwork:(BOOL)anyNetwork
      completion:(void (^)(NSURL *_Nullable file, NSInteger status, BOOL full))completion {
  NSData *part = [self takePartForURL:remote];
  static NSURLSession *wifi, *any;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.URLCache = nil;
    any = [NSURLSession sessionWithConfiguration:config];
    config.allowsCellularAccess = NO;
    config.allowsExpensiveNetworkAccess = NO;
    config.allowsConstrainedNetworkAccess = NO;
    wifi = [NSURLSession sessionWithConfiguration:config];
#if TARGET_OS_IPHONE
    // O app saiu da frente: o iPhone pode fechá-lo, e o que já baixou precisa estar no disco
    [[NSNotificationCenter defaultCenter] addObserverForName:UIApplicationDidEnterBackgroundNotification
                                                      object:nil
                                                       queue:nil
                                                  usingBlock:^(NSNotification *note) {
                                                    [self pauseDownload];
                                                  }];
#endif
  });
  __block __weak NSURLSessionDownloadTask *mine = nil;
  void (^finished)(NSURL *, NSURLResponse *, NSError *) = ^(NSURL *location, NSURLResponse *response, NSError *error) {
    @synchronized(self) {
      // Outro pode ter começado enquanto este parava
      if (gDownload == mine) gDownload = nil;
    }
    NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)response).statusCode : 0;
    if (error || !location || status < 200 || status > 299) {
      NSData *fresh = error.userInfo[NSURLSessionDownloadTaskResumeData];
      BOOL full = KeyconVideoDiskIsFull(error);
      if (part && !fresh && !full && ![self connectionFell:error]) {
        // A parte guardada não serve mais (o link dela venceu, ou o iPhone limpou os
        // temporários): recomeça do zero, com o link de agora
        [self dropPart:part];
        [self download:remote anyNetwork:anyNetwork completion:completion];
        return;
      }
      if (full) {
        // O que já baixou só atrapalharia
        [self dropPart:fresh ?: part];
        [self dropStrandedParts];
      } else if (error.code != NSURLErrorCancelled) {
        // Parado por nós (Cancelled): quem parou já guardou a parte dele, ou desistiu
        [self keepPart:fresh ?: part forURL:remote];
      }
      completion(nil, error ? 0 : status, full);
      return;
    }
    // O AVFoundation reconhece o vídeo pela extensão; "qt  " no começo = MOV
    NSFileHandle *handle = [NSFileHandle fileHandleForReadingFromURL:location error:nil];
    NSData *head = [handle readDataOfLength:12];
    [handle closeFile];
    const char *bytes = head.bytes;
    BOOL mp4 = head.length == 12 && memcmp(bytes + 4, "ftyp", 4) == 0 && memcmp(bytes + 8, "qt  ", 4) != 0;
    NSURL *kept = [[[self scratchFile] URLByDeletingPathExtension] URLByAppendingPathExtension:(mp4 ? @"mp4" : @"mov")];
    BOOL moved = [[NSFileManager defaultManager] moveItemAtURL:location toURL:kept error:nil];
    completion(moved ? kept : nil, 0, NO);
  };
  NSURLSession *session = anyNetwork ? any : wifi;
  NSURLSessionDownloadTask *task = part ? [session downloadTaskWithResumeData:part completionHandler:finished]
                                        : [session downloadTaskWithURL:remote completionHandler:finished];
  @synchronized(self) {
    mine = task;
    gDownload = task;
    gDownloadURL = remote;
  }
  [task resume];
}

RCT_EXPORT_METHOD(cacheInfo:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSArray<NSURL *> *videos = [KeyconSmartVideo cachedVideos];
  long long total = 0;
  for (NSURL *file in videos) total += KeyconVideoFileSize(file);
  resolve(@{@"files" : @(videos.count), @"bytes" : @(total)});
}

RCT_EXPORT_METHOD(clearCache:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  gClears++;
  [KeyconSmartVideo cancelAll];
  @synchronized([KeyconSmartVideo class]) {
    if (gDownload) [KeyconSmartVideo discard:gDownload];
  }
  dispatch_async([KeyconSmartVideo workQueue], ^{
    KeyconVideoRemove([KeyconSmartVideo cacheDir]);
    KeyconVideoRemove([KeyconSmartVideo sourceDir]);
    KeyconVideoRemove([KeyconSmartVideo partDir]);
    [KeyconSmartVideo dropLooseParts];
    resolve(@YES);
  });
}

/** O relatório dos testes: o aparelho e os últimos passos. */
RCT_EXPORT_METHOD(getReport:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  struct utsname name;
  uname(&name);
  resolve(@{
    @"device" : [NSString stringWithUTF8String:name.machine] ?: @"",
    @"system" : [NSProcessInfo processInfo].operatingSystemVersionString ?: @"",
    @"entries" : [KeyconSmartVideo reportEntries],
  });
}

@end
