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
// fica guardado e a próxima tentativa continua dali. No teclado, um vídeo 4K pode passar
// da memória: a conversão para antes de o iPhone fechar o teclado, tenta uma resolução
// menor e, se não der, deixa o vídeo marcado para o app preparar primeiro ("Marca do teclado").
//
// Este arquivo entra nos dois alvos (ios/project.yml: pasta Shared).
#import "KeyconSmartVideo.h"

#import <CommonCrypto/CommonDigest.h>
#import <TargetConditionals.h>
#import <os/proc.h>
#import <sys/utsname.h>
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
static const int kMaxAttempts = 3;

/// Memória que sobra para o teclado: abaixo da primeira começa em 480p; abaixo da
/// segunda está no aperto; abaixo da terceira para, antes que o iPhone feche o teclado.
static const long long kMemoryFor720 = 25 * 1024 * 1024;
static const long long kMemoryTight = 15 * 1024 * 1024;
static const long long kMemoryStop = 6 * 1024 * 1024;

/// O vídeo que ainda está subindo tem um endereço provisório; no fim do envio, `adopt` troca pelo definitivo.
static NSString *const kPendingScheme = @"keycon-upload";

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

/** Pasta temporária deste processo; o que ficou de uma vez anterior sai depois de `age` segundos. */
+ (NSURL *)tempDir:(NSString *)name keepingFor:(NSTimeInterval)age {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:name isDirectory:YES];
  [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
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
  NSURL *dir = [self tempDir:@"smart-video-tmp" keepingFor:60 * 60];
  return [dir URLByAppendingPathComponent:[[NSUUID UUID].UUIDString stringByAppendingPathExtension:@"mp4"]];
}

/** Os vídeos baixados, até ficarem prontos: se o iPhone interromper, não baixa de novo. */
+ (NSURL *)sourceDir {
  return [self tempDir:@"smart-video-src" keepingFor:24 * 60 * 60];
}

+ (nullable NSURL *)keptSourceForURL:(NSURL *)remote {
  NSString *key = [self keyForURL:remote];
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
  return [[NSFileManager defaultManager] moveItemAtURL:file toURL:kept error:nil] ? kept : file;
}

+ (BOOL)hasSpaceFor:(long long)bytes {
  NSNumber *free = nil;
  NSURL *home = [NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES];
  [home getResourceValue:&free forKey:NSURLVolumeAvailableCapacityForImportantUsageKey error:nil];
  // Sem a medida (0 ou nil), tenta assim mesmo: a gravação avisa se faltar espaço
  return free.longLongValue <= 0 || free.longLongValue > bytes + 100 * kMB;
}

#pragma mark - Cache das versões prontas

+ (NSString *)keyForURL:(NSURL *)url {
  NSString *base = [NSString stringWithFormat:@"%@%@", url.host.lowercaseString ?: @"", url.path ?: @""];
  NSData *data = [base dataUsingEncoding:NSUTF8StringEncoding];
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, hash);
  NSMutableString *hex = [NSMutableString string];
  for (int i = 0; i < 20; i++) [hex appendFormat:@"%02x", hash[i]];
  return hex;
}

/** <chave>.mp4 (o vídeo), .json (o que ele é), .mark (marca do teclado), .resume (download pela metade). */
+ (NSURL *)file:(NSString *)key ext:(NSString *)ext {
  return [[self cacheDir] URLByAppendingPathComponent:[key stringByAppendingPathExtension:ext]];
}

+ (nullable NSURL *)readyFileForKey:(NSString *)key {
  NSData *json = [NSData dataWithContentsOfURL:[self file:key ext:@"json"]];
  NSDictionary *record = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
  if (![record isKindOfClass:[NSDictionary class]] || ![record[@"ext"] isKindOfClass:[NSString class]]) return nil;
  NSURL *file = [self file:key ext:record[@"ext"]];
  long long size = KeyconVideoFileSize(file);
  if (size <= 0) return nil;
  long long limit = [self pasteLimitBytes];
  // Otimizado para outro limite: refaz (limite maior = mais qualidade; menor = precisa caber)
  if ([record[@"optimized"] boolValue] ? [record[@"limit"] longLongValue] != limit : size > limit) return nil;
  return file;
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
  [self removeReady:key];
  // O M4V já conferido é um MP4 com outro nome: vai com o nome que mais apps colam
  NSString *ext = [file.pathExtension.lowercaseString isEqualToString:@"mov"] ? @"mov" : @"mp4";
  NSURL *target = [self file:key ext:ext];
  BOOL ok = move ? [fm moveItemAtURL:file toURL:target error:nil] : [fm copyItemAtURL:file toURL:target error:nil];
  if (!ok) return nil;
  [fm setAttributes:@{NSFileModificationDate : [NSDate date]} ofItemAtPath:target.path error:nil];
  NSDictionary *record = @{
    @"ext" : ext,
    @"optimized" : info[@"optimized"] ?: @NO,
    @"limit" : info[@"limit"] ?: @([self pasteLimitBytes]),
  };
  if (![[NSJSONSerialization dataWithJSONObject:record options:0 error:nil] writeToURL:[self file:key ext:@"json"] atomically:YES]) {
    KeyconVideoRemove(target);
    return nil;
  }
  for (NSString *old in @[ @"mark", @"resume" ]) KeyconVideoRemove([self file:key ext:old]);
  [self trimKeeping:target.lastPathComponent];
  return target;
}

/** Os vídeos guardados, do usado há mais tempo para o mais recente. */
+ (NSArray<NSURL *> *)cachedVideos {
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [self cacheDir];
  NSMutableDictionary<NSURL *, NSDate *> *dates = [NSMutableDictionary dictionary];
  for (NSString *name in [fm contentsOfDirectoryAtPath:dir.path error:nil]) {
    if (![@[ @"mp4", @"mov" ] containsObject:name.pathExtension]) continue;
    NSURL *file = [dir URLByAppendingPathComponent:name];
    dates[file] = [fm attributesOfItemAtPath:file.path error:nil].fileModificationDate ?: [NSDate distantPast];
  }
  return [dates keysSortedByValueUsingSelector:@selector(compare:)];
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

+ (BOOL)isRunning:(NSString *)key {
  NSMutableDictionary *running = [self running];
  @synchronized(running) {
    return running[key] != nil;
  }
}

+ (void)cancelAll {
  [self cancel:nil];
}

/** `key` = só este vídeo; nil = todos. */
+ (void)cancel:(nullable NSString *)key {
  NSMutableDictionary<NSString *, NSMutableArray<KeyconVideoRun *> *> *running = [self running];
  @synchronized(running) {
    for (NSString *each in running) {
      if (key && ![each isEqualToString:key]) continue;
      for (KeyconVideoRun *run in running[each]) run.cancelled = YES;
    }
  }
}

/** Pede ao iPhone uns segundos a mais se a pessoa trocar de app no meio; quando acabam, para direito. */
+ (void)keepAwake:(KeyconVideoRun *)run during:(dispatch_block_t)work {
#if TARGET_OS_IPHONE
  dispatch_semaphore_t finished = dispatch_semaphore_create(0);
  __block BOOL held = NO;
  [[NSProcessInfo processInfo] performExpiringActivityWithReason:@"KEYCON: preparar o vídeo" usingBlock:^(BOOL expired) {
    // "expired" já na primeira chamada = o iPhone não deu o tempo a mais: segue sem ele
    if (expired) {
      if (held) run.expired = YES;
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

#pragma mark - Marca do teclado (<chave>.mark)

// O iPhone fecha sem avisar o teclado que passa da memória. Enquanto converte, o teclado
// deixa anotado "<resolução> <estado>"; se a anotação sobrou, foi fechado no meio:
//   start = nem chegou ao primeiro quadro · low = com a memória no aperto → foi a memória:
//           na próxima vez tenta 480p; se já era 480p, só o app prepara;
//   ok    = havia memória de sobra → foi outra coisa (a pessoa trocou de app).
// O app prepara primeiro os vídeos com esta marca.

+ (void)mark:(NSString *)key side:(NSInteger)side state:(NSString *)state {
  [[NSString stringWithFormat:@"%ld %@", (long)side, state] writeToURL:[self file:key ext:@"mark"]
                                                           atomically:NO
                                                             encoding:NSUTF8StringEncoding
                                                                error:nil];
}

/** A resolução em que a memória do teclado não deu, nas últimas 24 h (0 = nenhuma). */
+ (NSInteger)sideThatFailed:(NSString *)key {
  NSURL *file = [self file:key ext:@"mark"];
  NSString *text = [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil];
  if (!text || [text hasSuffix:@"ok"]) return 0;
  NSDate *date = [[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:nil].fileModificationDate;
  return date && -date.timeIntervalSinceNow > 24 * 60 * 60 ? 0 : text.integerValue;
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
  if (![self hasSpaceFor:limit]) {
    *error = KeyconVideoMakeError(KeyconVideoErrorNoSpace);
    return nil;
  }
  __block NSInteger maxShort = 1080;
  if (lowMemory) {
    NSInteger failed = [self sideThatFailed:key];
    if (failed > 0 && failed <= 480) {
      *error = KeyconVideoMakeError(KeyconVideoErrorMemory);
      return nil;
    }
    long long available = (long long)os_proc_available_memory();  // 0 no simulador
    maxShort = failed || (available > 0 && available < kMemoryFor720) ? 480 : 720;
  }

  __block NSString *state = nil;
  __block double reported = -1;
  __block long long lowest = LLONG_MAX;
  KeyconVideoFrame onFrame = ^NSError *(double fraction) {
    if (progress && fraction - reported >= 0.02) {
      reported = fraction;
      progress(fraction);
    }
    long long available = lowMemory ? (long long)os_proc_available_memory() : 0;
    if (available <= 0) return nil;
    if (available < lowest) {
      lowest = available;
      stats[@"minFreeMB"] = @(available / kMB);
    }
    if (available < kMemoryStop) return KeyconVideoMakeError(KeyconVideoErrorMemory);
    NSString *now = available < kMemoryTight ? @"low" : @"ok";
    if (![now isEqualToString:state]) {
      state = now;
      [self mark:key side:maxShort state:now];
    }
    return nil;
  };

  double scale = 1;
  NSDictionary *best = nil;
  for (int attempt = 1; attempt <= kMaxAttempts; attempt++) {
    KeyconVideoPlan plan = [KeyconVideoEncoder planFor:source target:limit scale:scale maxShort:maxShort];
    stats[@"attempts"] = @(attempt);
    reported = -1;
    if (lowMemory) {
      state = nil;
      [self mark:key side:maxShort state:@"start"];
    }
    NSError *failure = [KeyconVideoEncoder encode:input
                                               to:output
                                             plan:plan
                                         duration:[source[@"duration"] doubleValue]
                                              run:run
                                          onFrame:onFrame];
    if (failure) {
      BOOL memory = KeyconVideoIsError(failure, KeyconVideoErrorMemory);
      // Pesado demais nesta resolução: tenta uma menor antes de desistir
      NSInteger side = MIN(plan.width, plan.height);
      if ((memory || KeyconVideoIsError(failure, KeyconVideoErrorFailed)) && side > 480 && attempt < kMaxAttempts) {
        maxShort = side > 720 ? 720 : 480;
        continue;
      }
      // Sem memória nem na menor: fica a marca, e o app prepara este vídeo primeiro
      if (memory) [self mark:key side:480 state:@"low"];
      else if (lowMemory) KeyconVideoRemove([self file:key ext:@"mark"]);
      *error = failure;
      return nil;
    }
    NSDictionary *result = [KeyconVideoEncoder analyze:output];
    if (![KeyconVideoEncoder isIntact:result source:source]) {
      KeyconVideoRemove(output);
      if (lowMemory) KeyconVideoRemove([self file:key ext:@"mark"]);
      *error = KeyconVideoMakeError(KeyconVideoErrorFailed);
      return nil;
    }
    best = result;
    long long size = [result[@"size"] longLongValue];
    // Coube, ou já está na menor qualidade aceitável (vídeo muito longo)
    if (size <= limit || plan.videoBps <= [KeyconVideoEncoder minVideoBps]) break;
    scale *= 0.95 * (double)limit / (double)size;
  }
  NSMutableDictionary *info = [best mutableCopy];
  info[@"optimized"] = @YES;
  info[@"limit"] = @(limit);
  info[@"overLimit"] = @([best[@"size"] longLongValue] > limit);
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
  NSURL *cached = [self readyFileForKey:key];
  if (cached) {
    *info = [KeyconVideoEncoder analyze:cached];
    return cached;
  }

  long long limit = [self pasteLimitBytes];
  NSDate *start = [NSDate date];
  NSDictionary *source = [KeyconVideoEncoder analyze:file];
  NSMutableDictionary *entry = [@{@"step" : lowMemory ? @"keyboard" : @"app", @"source" : source, @"limitMB" : @(limit / kMB)} mutableCopy];
  NSURL *ready = nil;
  if (![source[@"readable"] boolValue]) {
    *error = KeyconVideoMakeError(KeyconVideoErrorUnreadable);
  } else if ([KeyconVideoEncoder isReady:source limit:limit]) {
    // Já serve: vai como está, sem perder qualidade
    ready = [self storeAsIs:file key:key source:source consume:consume info:info];
  } else {
    NSURL *output = [self scratchFile];
    NSDictionary *made = [self optimize:file to:output source:source key:key lowMemory:lowMemory run:run progress:progress stats:entry error:error];
    if (made) {
      *info = made;
      ready = [self store:output key:key info:made move:YES];
    }
    if (!ready) KeyconVideoRemove(output);
  }
  if (ready) entry[@"result"] = *info;
  else if (!*error) *error = KeyconVideoMakeError(KeyconVideoErrorNoSpace);
  if (*error) entry[@"error"] = @((*error).code);
  entry[@"seconds"] = @(round(-start.timeIntervalSinceNow * 10) / 10);
  [self report:entry];
  return ready;
}

+ (nullable NSURL *)storeAsIs:(NSURL *)file key:(NSString *)key source:(NSDictionary *)source consume:(BOOL)consume info:(NSDictionary **)info {
  if ([source[@"container"] isEqualToString:@"mov"]) {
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
  [self start:run key:key];
  NSURL *source = consume ? [self keepSource:file key:key] : file;
  dispatch_async([self workQueue], ^{
    @autoreleasepool {
      __block NSURL *ready = nil;
      __block NSDictionary *info = nil;
      __block NSError *error = nil;
      [self keepAwake:run during:^{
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
      // Interrompido: o vídeo baixado fica para a próxima tentativa
      if (consume && !KeyconVideoIsError(error, KeyconVideoErrorInterrupted)) KeyconVideoRemove(source);
      [self finish:run key:key];
      completion(ready, ready ? info : nil, ready ? nil : error ?: KeyconVideoMakeError(KeyconVideoErrorFailed));
    }
  });
}

#pragma mark - API JS (src/native/SmartVideo.ts)

/** O JS recebe: { size, optimized, overLimit }; null = não deu agora (interrompido), tenta outra hora. */
+ (KeyconVideoReady)answer:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject {
  return ^(NSURL *ready, NSDictionary *info, NSError *error) {
    if (ready) {
      resolve(@{
        @"size" : info[@"size"] ?: @0,
        @"optimized" : info[@"optimized"] ?: @NO,
        @"overLimit" : info[@"overLimit"] ?: @NO,
      });
    } else if (KeyconVideoIsError(error, KeyconVideoErrorInterrupted)) {
      resolve([NSNull null]);
    } else {
      reject(@"E_VIDEO", error.localizedDescription, error);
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
  // O padrão não fica gravado: se uma versão nova mudar o padrão, vale o novo
  if ((NSInteger)limitMB == kDefaultLimitMB) [defaults removeObjectForKey:kLimitKey];
  else [defaults setInteger:(NSInteger)limitMB forKey:kLimitKey];
  [defaults setObject:copyMode forKey:kModeKey];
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
  if (!remote) [KeyconSmartVideo cancel:key];
  // Na fila: espera a conversão dele terminar
  dispatch_async([KeyconSmartVideo workQueue], ^{
    NSURL *file = [KeyconSmartVideo readyFileForKey:key];
    NSData *json = [NSData dataWithContentsOfURL:[KeyconSmartVideo file:key ext:@"json"]];
    NSDictionary *record = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
    NSURL *ready = file && remote ? [KeyconSmartVideo store:file key:[KeyconSmartVideo keyForURL:remote] info:record move:YES] : nil;
    [KeyconSmartVideo removeReady:key];
    resolve(@(ready != nil));
  });
}

/**
 * Como está cada vídeo: "ready" (pronto), "busy" (preparando agora), "wanted" (o teclado
 * tentou e não teve memória: é o primeiro da fila) ou "missing".
 */
RCT_EXPORT_METHOD(states:(NSArray<NSString *> *)remoteUrls
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSMutableArray<NSString *> *states = [NSMutableArray arrayWithCapacity:remoteUrls.count];
  for (NSString *url in remoteUrls) {
    NSURL *remote = [NSURL URLWithString:url];
    NSString *key = remote ? [KeyconSmartVideo keyForURL:remote] : @"";
    NSString *state = @"missing";
    if (remote && [KeyconSmartVideo readyFileForKey:key]) state = @"ready";
    else if ([KeyconSmartVideo isRunning:key]) state = @"busy";
    else if (remote && [KeyconSmartVideo sideThatFailed:key] > 0) state = @"wanted";
    [states addObject:state];
  }
  resolve(states);
}

/**
 * App: baixa um vídeo que já estava no Locker e prepara, para o teclado achar pronto. Sem
 * `anyNetwork`, só no Wi-Fi, sem Pouca Energia e com o iPhone frio. O download interrompido
 * continua de onde parou na próxima vez. null = não deu agora; tenta outra hora.
 */
RCT_EXPORT_METHOD(prepareRemote:(NSString *)remoteUrl
                  size:(double)size
                  anyNetwork:(BOOL)anyNetwork
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  NSProcessInfo *process = [NSProcessInfo processInfo];
  BOOL tired = process.isLowPowerModeEnabled || process.thermalState >= NSProcessInfoThermalStateSerious;
  if (!remote || (tired && !anyNetwork)) {
    resolve([NSNull null]);
    return;
  }
  void (^prepare)(NSURL *) = ^(NSURL *file) {
    [KeyconSmartVideo prepareFile:file
                           remote:remote
                          consume:YES
                        lowMemory:NO
                         progress:nil
                       completion:[KeyconSmartVideo answer:resolve reject:reject]];
  };
  NSURL *kept = [KeyconSmartVideo keptSourceForURL:remote];
  if (kept) {
    prepare(kept);
    return;
  }
  if (![KeyconSmartVideo hasSpaceFor:(long long)size + [KeyconSmartVideo pasteLimitBytes] + 400 * kMB]) {
    NSError *error = KeyconVideoMakeError(KeyconVideoErrorNoSpace);
    reject(@"E_VIDEO", error.localizedDescription, error);
    return;
  }
  NSURL *partFile = [KeyconSmartVideo file:[KeyconSmartVideo keyForURL:remote] ext:@"resume"];
  NSData *part = [NSData dataWithContentsOfURL:partFile];
  KeyconVideoRemove(partFile);
  [KeyconSmartVideo download:remote part:part anyNetwork:anyNetwork completion:^(NSURL *file, NSData *rest, NSInteger status) {
    if (file) {
      prepare(file);
    } else if (status >= 400) {
      // O link venceu ou o arquivo saiu da nuvem: não é a internet, segue para o próximo
      reject(@"E_VIDEO", [NSString stringWithFormat:@"HTTP %ld", (long)status], nil);
    } else {
      if (rest.length) [rest writeToURL:partFile atomically:YES];
      resolve([NSNull null]);
    }
  }];
}

/** Baixa para o disco. Sem arquivo: `rest` = o que dá para continuar depois; `status` = a resposta do servidor (0 = sem internet). */
+ (void)download:(NSURL *)remote
            part:(nullable NSData *)part
      anyNetwork:(BOOL)anyNetwork
      completion:(void (^)(NSURL *_Nullable file, NSData *_Nullable rest, NSInteger status))completion {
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
  });
  void (^finished)(NSURL *, NSURLResponse *, NSError *) = ^(NSURL *location, NSURLResponse *response, NSError *error) {
    NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)response).statusCode : 0;
    if (error || !location || status < 200 || status > 299) {
      // A parte guardada tem o link antigo, que pode ter vencido: recomeça com o de agora
      if (part.length && status >= 400) [self download:remote part:nil anyNetwork:anyNetwork completion:completion];
      else completion(nil, error.userInfo[NSURLSessionDownloadTaskResumeData], error ? 0 : status);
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
    completion(moved ? kept : nil, nil, 0);
  };
  NSURLSession *session = anyNetwork ? any : wifi;
  NSURLSessionDownloadTask *task = part.length ? [session downloadTaskWithResumeData:part completionHandler:finished]
                                               : [session downloadTaskWithURL:remote completionHandler:finished];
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
  dispatch_async([KeyconSmartVideo workQueue], ^{
    KeyconVideoRemove([KeyconSmartVideo cacheDir]);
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
