// Teste do KeyconSmartVideo (ver run.sh): prepara cada vídeo como o app e o teclado fazem.
//   main videos <pasta dos vídeos> <pasta de saída> <limite MB> [app|teclado]
//   main casos  <vídeo longo> <vídeo curto que precisa converter> <mov que já serve>
#import <AVFoundation/AVFoundation.h>
#import <CommonCrypto/CommonDigest.h>
#import <Foundation/Foundation.h>
#import <mach/mach.h>
#import <objc/runtime.h>
#import "KeyconSmartVideo.h"
#import "KeyconVideoEncoder.h"

@interface KeyconSmartVideo (Teste)
- (void)setConfig:(double)limitMB copyMode:(NSString *)mode resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
- (void)prepareLocal:(NSString *)uri remoteUrl:(NSString *)url resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
- (void)adopt:(NSString *)pending remoteUrl:(NSString *)url resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
- (void)states:(NSArray *)urls resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
- (void)getReport:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
+ (NSMutableDictionary<NSString *, NSMutableArray<KeyconVideoRun *> *> *)running;
+ (NSString *)keyForURL:(NSURL *)url;
+ (NSUserDefaults *)defaults;
+ (void)mark:(NSString *)key tried:(NSInteger)tried;
+ (NSInteger)markOf:(NSString *)key;
+ (BOOL)closesKeyboard:(NSInteger)way;
+ (NSURL *)closedFile;
+ (NSURL *)awayFile;
+ (void)removeReady:(NSString *)key;
+ (NSArray *)reportEntries;
+ (NSURL *)unfinishedFile;
+ (NSURL *)lastMomentFile;
+ (NSURL *)file:(NSString *)key ext:(NSString *)ext;
+ (NSURL *)keepSource:(NSURL *)file key:(NSString *)key;
+ (NSURL *)store:(NSURL *)file key:(NSString *)key info:(NSDictionary *)info move:(BOOL)move;
- (void)clearCache:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
@end

/// Memória que "sobra" para o teclado (stubs-mac/os/proc.h).
enum { sobra = 40 << 20 };
static size_t memoria = sobra;
size_t testeMemoriaLivre(void) { return memoria; }

/// Quando não é zero, o serviço de vídeo do iPhone (ou o teclado) responde com este erro, sem começar.
static NSInteger falhaIPhone = 0, falhaTeclado = 0;
/// A pessoa sai do app e volta durante a conversão pelo serviço do iPhone; ou ela já estava fora, e só volta.
static BOOL saiuEVoltou = NO, voltou = NO;
/// A primeira versão sai grande demais. 2 = e, na segunda, a pessoa sai do app.
static int grandeDemais = 0;
static BOOL sai = NO;
/// O serviço de vídeo do iPhone aceita o pedido e nunca responde; ou nem entrega os quadros a quem converte.
static BOOL calado = NO, travado = NO;
/// Quando não é zero, o espaço livre do iPhone.
static long long espaco = 0;
@implementation KeyconVideoEncoder (Teste)
+ (NSError *)teste_encode:(NSURL *)input to:(NSURL *)output plan:(KeyconVideoPlan)plan duration:(double)duration lean:(BOOL)lean
                      run:(KeyconVideoRun *)run onFrame:(KeyconVideoFrame)onFrame {
  if (falhaTeclado) return KeyconVideoMakeError(falhaTeclado);
  return [self teste_encode:input to:output plan:plan duration:duration lean:lean run:run onFrame:onFrame];
}
+ (NSError *)teste_export:(NSURL *)input to:(NSURL *)output plan:(KeyconVideoPlan)plan limit:(long long)limit
                      run:(KeyconVideoRun *)run onFrame:(KeyconVideoFrame)onFrame {
  if (saiuEVoltou) { KeyconSmartVideo.isOnScreen = NO; KeyconSmartVideo.isOnScreen = YES; }
  if (voltou) KeyconSmartVideo.isOnScreen = YES;
  if (sai) {
    sai = NO;
    KeyconSmartVideo.isOnScreen = NO;
    return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  }
  if (grandeDemais) {
    // Em 1080p: em 720p, conforme o vídeo criado em cada rodada, às vezes cabia
    sai = grandeDemais == 2;
    grandeDemais = 0;
    limit *= 20; plan.videoBps *= 20; plan.width = 1920; plan.height = 1080;
  }
  if (falhaIPhone) return KeyconVideoMakeError(falhaIPhone);
  return [self teste_export:input to:output plan:plan limit:limit run:run onFrame:onFrame];
}
+ (NSTimeInterval)teste_stuckAfter { return calado || travado ? 10 : [self teste_stuckAfter]; }
@end
@implementation AVAssetExportSession (Teste)
- (void)teste_exportAsynchronouslyWithCompletionHandler:(void (^)(void))handler {
  if (!calado) [self teste_exportAsynchronouslyWithCompletionHandler:handler];
}
@end
@implementation AVAssetReaderOutput (Teste)
- (CMSampleBufferRef)teste_copyNextSampleBuffer CF_RETURNS_RETAINED {
  while (travado) [NSThread sleepForTimeInterval:0.1];
  return [self teste_copyNextSampleBuffer];
}
@end
@implementation KeyconSmartVideo (TesteEspaco)
+ (long long)teste_freeBytes:(BOOL)cleanable { return espaco ?: [self teste_freeBytes:cleanable]; }
@end
static void troca(Class class, SEL a, SEL b) {
  method_exchangeImplementations(class_getClassMethod(class, a), class_getClassMethod(class, b));
}

@interface NSFileManager (Teste)
@end
@implementation NSFileManager (Teste)
// Sem App Group na linha de comando: uma pasta só deste processo (as partes rodam ao mesmo tempo)
- (NSURL *)teste_container:(NSString *)group {
  return [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:@"grupo"] isDirectory:YES];
}
@end
/// Os ajustes (limite) também são só deste processo.
static NSUserDefaults *testeAjustes(id self, SEL _cmd) {
  static NSUserDefaults *ajustes;
  if (!ajustes) ajustes = [[NSUserDefaults alloc] initWithSuiteName:[NSString stringWithFormat:@"keycon.teste.%d", getpid()]];
  return ajustes;
}

static int bad = 0;
static void check(BOOL ok, NSString *what) {
  if (!ok) { bad++; printf("    FALHOU: %s\n", what.UTF8String); }
}

static NSString *hashOf(NSURL *file) {
  NSFileHandle *h = [NSFileHandle fileHandleForReadingFromURL:file error:nil];
  CC_SHA256_CTX ctx; CC_SHA256_Init(&ctx);
  while (YES) { @autoreleasepool {
    NSData *d = [h readDataOfLength:4 << 20];
    if (!d.length) break;
    CC_SHA256_Update(&ctx, d.bytes, (CC_LONG)d.length);
  } }
  unsigned char out[CC_SHA256_DIGEST_LENGTH]; CC_SHA256_Final(out, &ctx);
  return [[NSData dataWithBytes:out length:sizeof(out)] base64EncodedStringWithOptions:0];
}

static double peakMB(void) {
  task_vm_info_data_t info; mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  if (task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&info, &count) != KERN_SUCCESS) return 0;
  return info.ledger_phys_footprint_peak / 1048576.0;
}

typedef struct { double secs; int steps; } Timing;
/// Este tempo sem andar = travou. O Mac da CI converte devagar (sem placa de vídeo), mas sempre anda.
static const double kStuck = 90;

static NSURL *prepare(NSURL *file, NSURL *remote, BOOL consume, BOOL keyboard, void (^_Nullable during)(void),
                      NSDictionary **info, NSError **error, Timing *timing) {
  NSDate *start = [NSDate date];
  dispatch_semaphore_t sem = dispatch_semaphore_create(0);
  __block NSURL *ready; __block NSDictionary *i; __block NSError *e; __block int steps = 0;
  __block volatile double at = 0, moved = CFAbsoluteTimeGetCurrent();
  [KeyconSmartVideo prepareFile:file remote:remote consume:consume lowMemory:keyboard progress:^(double f) { steps++; at = f; moved = CFAbsoluteTimeGetCurrent(); if (steps == 2 && during) during(); }
                     completion:^(NSURL *r, NSDictionary *a, NSError *b) { ready = r; i = a; e = b; dispatch_semaphore_signal(sem); }];
  while (dispatch_semaphore_wait(sem, dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC)) != 0) {
    if (CFAbsoluteTimeGetCurrent() - moved < kStuck) continue;
    printf("    FALHOU: travou em %.0f%% (%.0f s sem andar): %s\n", at * 100, kStuck, file.lastPathComponent.UTF8String);
    system([NSString stringWithFormat:@"sample %d 1 2>/dev/null | sed -n '/Call graph/,/Total number/p' | cut -c1-170 | head -150", getpid()].UTF8String);
    exit(3);
  }
  if (info) *info = i;
  if (error) *error = e;
  if (timing) *timing = (Timing){-[start timeIntervalSinceNow], steps};
  return ready;
}

static id call(void (^work)(RCTPromiseResolveBlock, RCTPromiseRejectBlock)) {
  dispatch_semaphore_t sem = dispatch_semaphore_create(0);
  __block id result;
  work(^(id r) { result = r; dispatch_semaphore_signal(sem); }, ^(NSString *c, NSString *m, NSError *e) { result = e ?: (id)m; dispatch_semaphore_signal(sem); });
  dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
  return result;
}

static NSUInteger filesIn(NSString *name) {
  NSString *dir = [NSTemporaryDirectory() stringByAppendingPathComponent:name];
  return [[NSFileManager defaultManager] contentsOfDirectoryAtPath:dir error:nil].count;
}
/// Os vídeos baixados que esperam outra tentativa (no App Group).
static NSUInteger sources(void) { return filesIn(@"grupo/Library/Caches/smart-video-src"); }

static void runVideos(NSURL *dir, NSURL *out, double limitMB, BOOL keyboard) {
  NSFileManager *fm = [NSFileManager defaultManager];
  for (NSURL *file in [[fm contentsOfDirectoryAtURL:dir includingPropertiesForKeys:nil options:0 error:nil]
           sortedArrayUsingComparator:^(NSURL *a, NSURL *b) { return [a.lastPathComponent compare:b.lastPathComponent]; }]) {
    NSString *name = file.lastPathComponent;
    BOOL asIs = [name containsString:@"serve"];
    // Acima do limite, o som que o iPhone não lê é recusado (sairia mudo), e o longo demais também
    BOOL broken = [name containsString:@"quebrado"], extreme = [name containsString:@"extremo"];
    NSString *before = hashOf(file);
    NSDictionary *src = [KeyconVideoEncoder analyze:file], *info;
    NSError *err; Timing t;
    NSURL *remote = [NSURL URLWithString:[NSString stringWithFormat:@"https://r2.teste/locker/%f/%@?X-Amz-Signature=um", limitMB, name]];
    NSURL *ready = prepare(file, remote, NO, keyboard, nil, &info, &err, &t);
    printf("%-26s %7.1f MB %4.0fx%-4.0f %s %5.0fs", name.UTF8String, [src[@"size"] doubleValue] / 1048576, [src[@"width"] doubleValue],
           [src[@"height"] doubleValue], [src[@"videoCodec"] UTF8String] ?: "----", [src[@"duration"] doubleValue]);
    if (ready) {
      printf("  ->  %5.1f MB %4.0fx%-4.0f %s %2.0ffps %4.0fk %s em %.0fs (pico %.0f MB)\n", [info[@"size"] doubleValue] / 1048576,
             [info[@"width"] doubleValue], [info[@"height"] doubleValue], [info[@"videoCodec"] UTF8String], [info[@"fps"] doubleValue],
             [info[@"videoBitrate"] doubleValue] / 1000, [info[@"optimized"] boolValue] ? "OTIMIZADO" : "como está", t.secs, peakMB());
    } else printf("  ->  erro: %s\n", err.localizedDescription.UTF8String);

    check([hashOf(file) isEqualToString:before], @"o original mudou");
    if (broken) { check(!ready && err, @"deveria recusar"); continue; }
    check(ready != nil, @"não preparou");
    if (!ready) continue;
    check([info[@"optimized"] boolValue] != asIs, asIs ? @"converteu sem precisar" : @"não converteu");
    check([info[@"size"] doubleValue] <= limitMB * 1048576, @"passou do limite");
    check(fabs([info[@"duration"] doubleValue] - [src[@"duration"] doubleValue]) <= 1, @"duração diferente");
    check([info[@"hasAudio"] boolValue] == [src[@"hasAudio"] boolValue], @"som diferente");
    double r1 = [src[@"width"] doubleValue] / [src[@"height"] doubleValue], r2 = [info[@"width"] doubleValue] / [info[@"height"] doubleValue];
    check(fabs(r1 - r2) / r1 < 0.01, @"proporção diferente");
    check([info[@"width"] doubleValue] <= [src[@"width"] doubleValue], @"aumentou o vídeo");
    double side = MIN([info[@"width"] doubleValue], [info[@"height"] doubleValue]);
    if (keyboard) check(side <= 720 || asIs, @"teclado acima de 720p");
    if (keyboard && [name containsString:@"em-pe"]) check(side == 720, @"o vídeo em pé saiu pequeno");
    // Num vídeo curto caberia muito mais no limite, sem ninguém ver a diferença: só demoraria
    if (keyboard && [name containsString:@"hdr"]) check([info[@"videoBitrate"] doubleValue] < 8000000, @"gastou mais do que o plano");
    if (!asIs) check([info[@"videoCodec"] isEqual:@"avc1"] && (![info[@"hasAudio"] boolValue] || [info[@"audioCodec"] isEqual:@"aac "]), @"codec");
    if (!asIs && t.secs > 4) check(t.steps > 2, @"sem andamento");
    if (keyboard && !asIs) {
      NSDictionary *entry = [KeyconSmartVideo reportEntries].lastObject;
      printf("%28s%s, %d tentativa(s)\n", "", [entry[@"way"] UTF8String] ?: "?", [entry[@"attempts"] intValue]);
      // O serviço do iPhone não chega à qualidade de um longo demais: aí o teclado converte sozinho
      if (!extreme) check([entry[@"way"] isEqual:falhaIPhone ? @"720p" : @"iPhone"], @"não foi da primeira forma que serve");
      if (!extreme) check([entry[@"attempts"] intValue] == 1, @"a primeira versão não coube");
      if ([name containsString:@"longo"]) check(side == 360, @"não saiu em 360p");
    }
    // O link renovado (outra assinatura) acha o mesmo vídeo
    NSURL *renewed = [NSURL URLWithString:[remote.absoluteString stringByReplacingOccurrencesOfString:@"=um" withString:@"=dois"]];
    check([[KeyconSmartVideo readyFileForURL:renewed].lastPathComponent isEqual:ready.lastPathComponent], @"não achou no cache");
    [fm removeItemAtURL:[out URLByAppendingPathComponent:name] error:nil];
    [fm copyItemAtURL:ready toURL:[out URLByAppendingPathComponent:[name.stringByDeletingPathExtension stringByAppendingPathExtension:ready.pathExtension]] error:nil];
  }
}

/// Áudios: cada um vira um vídeo leve com capa, que o teclado cola. "quebrado" deve ser recusado.
static void runSounds(NSURL *dir, NSURL *out) {
  NSFileManager *fm = [NSFileManager defaultManager];
  for (NSURL *file in [[fm contentsOfDirectoryAtURL:dir includingPropertiesForKeys:nil options:0 error:nil]
           sortedArrayUsingComparator:^(NSURL *a, NSURL *b) { return [a.lastPathComponent compare:b.lastPathComponent]; }]) {
    NSString *name = file.lastPathComponent, *before = hashOf(file);
    NSDictionary *src = [KeyconVideoEncoder analyze:file], *info;
    NSError *err; Timing t;
    NSURL *remote = [NSURL URLWithString:[@"https://r2.teste/audios/" stringByAppendingString:name]];
    NSURL *ready = prepare(file, remote, NO, YES, nil, &info, &err, &t);
    printf("%-22s %6.2f MB %5.0fs  ->  %5.2f MB %s %.0fx%.0f %s %.1fs em %.1fs (pico %.0f MB) %s\n", name.UTF8String, [src[@"size"] doubleValue] / 1048576,
           [src[@"duration"] doubleValue], [info[@"size"] doubleValue] / 1048576, [info[@"videoCodec"] UTF8String] ?: "-", [info[@"width"] doubleValue],
           [info[@"height"] doubleValue], [info[@"audioCodec"] UTF8String] ?: "-", [info[@"duration"] doubleValue], t.secs, peakMB(), err.localizedDescription.UTF8String ?: "");
    check([hashOf(file) isEqualToString:before], @"o áudio original mudou");
    if ([name containsString:@"quebrado"]) {
      check(!ready && [err.localizedDescription containsString:@"áudio"], @"deveria recusar, falando do áudio");
      continue;
    }
    check(ready && [ready.pathExtension isEqual:@"mp4"] && [KeyconVideoEncoder isReady:info limit:24 << 20], @"não saiu um vídeo que cola");
    check([KeyconVideoEncoder isIntact:info source:src], @"faltou som ou duração");
    check([[KeyconSmartVideo readyFileForURL:remote].lastPathComponent isEqual:ready.lastPathComponent], @"o segundo envio não acha pronto");
    if (ready) [fm copyItemAtURL:ready toURL:[out URLByAppendingPathComponent:[name stringByAppendingPathExtension:@"mp4"]] error:nil];
  }
}

static NSURL *tempCopy(NSURL *file) {
  NSURL *to = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:
      [NSString stringWithFormat:@"%@.%@", [NSUUID UUID].UUIDString, file.pathExtension]]];
  [[NSFileManager defaultManager] copyItemAtURL:file toURL:to error:nil];
  return to;
}

/// Cancelar, interromper e continuar, vídeo que ainda está subindo, limite trocado, formato do relatório.
static void runCases(NSURL *big, NSURL *small, NSURL *mov, NSURL *pcm) {
  KeyconSmartVideo *module = [KeyconSmartVideo new];
  NSError *err; Timing t; NSDictionary *info;
  NSURL *remote = [NSURL URLWithString:@"https://r2.teste/casos/grande.mp4?X=1"];

  printf("Links: a assinatura não muda o vídeo, e o parâmetro que diz qual é o arquivo muda\n");
  BOOL (^same)(NSString *, NSString *) = ^BOOL(NSString *a, NSString *b) {
    return [[KeyconSmartVideo keyForURL:[NSURL URLWithString:a]] isEqual:[KeyconSmartVideo keyForURL:[NSURL URLWithString:b]]];
  };
  check(same(@"https://r2.teste/a.mp4?X-Amz-Date=1&X-Amz-Signature=1", @"https://R2.teste/a.mp4?X-Amz-Date=2&X-Amz-Signature=2"), @"R2 renovado");
  check(same(@"https://s.teste/sign/a.mp4?token=1", @"https://s.teste/sign/a.mp4?token=2"), @"Supabase renovado");
  check(!same(@"https://drive.teste/uc?export=download&id=A", @"https://drive.teste/uc?export=download&id=B"), @"dois arquivos do Drive com a mesma chave");

  printf("Passou do limite: a nova tentativa pede menos que a anterior\n");
  NSDictionary *tall = @{ @"duration" : @10, @"width" : @2160, @"height" : @3840, @"fps" : @30, @"hasAudio" : @YES, @"videoBitrate" : @45000000 };
  KeyconVideoPlan one = [KeyconVideoEncoder planFor:tall target:24 << 20 ceiling:DBL_MAX maxShort:1080];
  KeyconVideoPlan two = [KeyconVideoEncoder planFor:tall target:24 << 20 ceiling:one.videoBps * 0.9 maxShort:1080];
  check(one.width == 1080 && one.height == 1920 && two.videoBps <= one.videoBps * 0.9, [NSString stringWithFormat:@"%ldx%ld, de %.0f para %.0f", (long)one.width, (long)one.height, one.videoBps, two.videoBps]);

  printf("App e teclado guardando o mesmo vídeo ao mesmo tempo\n");
  NSURL *both = [NSURL URLWithString:@"https://r2.teste/casos/juntos.mp4"];
  NSDictionary *movInfo = [KeyconVideoEncoder analyze:mov];
  __block int lost = 0;
  dispatch_apply(40, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^(size_t i) {
    NSURL *stored = [KeyconSmartVideo store:mov key:[KeyconSmartVideo keyForURL:both] info:movInfo move:NO];
    if (stored && [[NSFileManager defaultManager] fileExistsAtPath:stored.path]) return;
    @synchronized(module) { lost++; }
  });
  check(lost == 0, [NSString stringWithFormat:@"%d de 40 se perderam", lost]);
  check([KeyconSmartVideo readyFileForURL:both] != nil && filesIn(@"smart-video-tmp") == 0, @"não ficou guardado, ou sobrou arquivo temporário");

  printf("Cancelar no meio\n");
  NSURL *ready = prepare(tempCopy(big), remote, YES, YES, ^{ [KeyconSmartVideo cancelAll]; }, nil, &err, &t);
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorCancelled), @"não cancelou");
  check(filesIn(@"smart-video-tmp") == 0 && sources() == 0, @"sobrou arquivo temporário");
  check([KeyconSmartVideo running].count == 0, @"ficou marcado como em andamento");
  check(![KeyconSmartVideo takeUnfinished], @"avisou que o iPhone fechou o teclado, e não fechou");

  printf("O iPhone interrompe (a pessoa troca de app) e a próxima vez aproveita o vídeo baixado\n");
  ready = prepare(tempCopy(small), remote, YES, YES, ^{ [KeyconSmartVideo interruptAll]; }, nil, &err, &t);
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"não parou quando o iPhone interrompeu");
  NSURL *kept = [KeyconSmartVideo keptSourceForURL:remote];
  check(kept != nil, @"não guardou o vídeo baixado");
  if (kept) {
    ready = prepare(kept, remote, YES, YES, nil, &info, &err, &t);
    check(ready && [info[@"optimized"] boolValue], @"não terminou na segunda vez");
    check([KeyconSmartVideo keptSourceForURL:remote] == nil, @"o vídeo baixado ficou no disco");
  }
  check(filesIn(@"smart-video-tmp") == 0, @"sobrou arquivo temporário");

  printf("Vídeo que ainda está subindo: versão provisória passa para o link definitivo\n");
  NSString *pending = @"keycon-upload://1-1/video", *final = @"https://r2.teste/casos/subiu.mov?X=1";
  id local = call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module prepareLocal:mov.absoluteString remoteUrl:pending resolver:a rejecter:b]; });
  check([local isKindOfClass:[NSDictionary class]] && ![local[@"optimized"] boolValue], @"o MOV que já serve não foi como está");
  id adopted = call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module adopt:pending remoteUrl:final resolver:a rejecter:b]; });
  check([adopted isEqual:@YES], @"não passou para o link definitivo");
  NSURL *moved = [KeyconSmartVideo readyFileForURL:[NSURL URLWithString:final]];
  check([moved.pathExtension isEqual:@"mp4"], @"o MOV não virou MP4");
  check([KeyconSmartVideo readyFileForURL:[NSURL URLWithString:pending]] == nil, @"a versão provisória ficou");
  check([[NSFileManager defaultManager] fileExistsAtPath:mov.path], @"o original sumiu");
  adopted = call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module adopt:@"keycon-upload://9-9/video" remoteUrl:final resolver:a rejecter:b]; });
  check([adopted isEqual:@NO], @"adotou uma versão que não existe");

  printf("Envio cancelado enquanto a versão dele é preparada: para na hora\n");
  dispatch_semaphore_t stopped = dispatch_semaphore_create(0);
  __block id gaveUp = nil;
  [module prepareLocal:big.absoluteString remoteUrl:@"keycon-upload://2-2/video"
              resolver:^(id r) { gaveUp = r; dispatch_semaphore_signal(stopped); }
              rejecter:^(NSString *c, NSString *m, NSError *e) { gaveUp = e; dispatch_semaphore_signal(stopped); }];
  [NSThread sleepForTimeInterval:1.5];
  NSDate *asked = [NSDate date];
  call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module adopt:@"keycon-upload://2-2/video" remoteUrl:@"" resolver:a rejecter:b]; });
  dispatch_semaphore_wait(stopped, DISPATCH_TIME_FOREVER);
  check([gaveUp isEqual:@{@"interrupted" : @YES}] && -asked.timeIntervalSinceNow < 5, @"continuou convertendo");
  check(filesIn(@"smart-video-tmp") == 0, @"sobrou arquivo temporário");

  NSString *(^stateOf)(NSURL *) = ^NSString *(NSURL *url) {
    return [call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module states:@[ url.absoluteString ] resolver:a rejecter:b]; }) firstObject];
  };
  NSURL *(^link)(NSString *) = ^NSURL *(NSString *name) {
    return [NSURL URLWithString:[NSString stringWithFormat:@"https://r2.teste/casos/%@.mp4?X=1", name]];
  };
  NSInteger (^side)(NSDictionary *) = ^NSInteger(NSDictionary *video) { return MIN([video[@"width"] integerValue], [video[@"height"] integerValue]); };
  NSString *(^lastWay)(void) = ^NSString *{ return [KeyconSmartVideo reportEntries].lastObject[@"way"] ?: @"nenhuma"; };
  BOOL (^smaller)(NSURL *, NSDictionary *) = ^BOOL(NSURL *file, NSDictionary *video) {
    return file && [video[@"optimized"] boolValue] && [video[@"size"] longLongValue] <= [KeyconSmartVideo pasteLimitBytes];
  };

  printf("Quase sem memória: quem converte é o iPhone, fora do teclado\n");
  NSURL *heavy = link(@"pesado");
  memoria = 4 << 20;
  ready = prepare(tempCopy(small), heavy, YES, YES, nil, &info, &err, &t);
  memoria = sobra;
  check(smaller(ready, info) && side(info) == 720, err.localizedDescription ?: @"não saiu menor");
  check([lastWay() isEqual:@"iPhone"], lastWay());
  check(filesIn(@"smart-video-tmp") == 0 && sources() == 0, @"sobrou arquivo temporário");
  check([KeyconSmartVideo markOf:[KeyconSmartVideo keyForURL:heavy]] == 0, @"a anotação ficou");

  printf("O iPhone não converte: o teclado converte sozinho\n");
  falhaIPhone = KeyconVideoErrorFailed;
  ready = prepare(tempCopy(small), link(@"sozinho"), YES, YES, nil, &info, &err, &t);
  check(smaller(ready, info) && side(info) == 720 && [lastWay() isEqual:@"720p"], lastWay());

  printf("E falta memória em 720p, mas ela volta: sai em 480p na mesma vez, e o app refaz melhor depois\n");
  NSURL *twice = link(@"duas-vezes");
  ready = prepare(tempCopy(small), twice, YES, YES, ^{
    memoria = 4 << 20;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_global_queue(0, 0), ^{ memoria = sobra; });
  }, &info, &err, &t);
  check(smaller(ready, info) && side(info) == 480, @"não tentou uma resolução menor");
  check([stateOf(twice) isEqual:@"reduced"], [NSString stringWithFormat:@"estado %@, e não reduced", stateOf(twice)]);
  ready = prepare(tempCopy(small), twice, YES, NO, nil, &info, &err, &t);
  check(ready && side(info) > 720 && [stateOf(twice) isEqual:@"ready"], @"o app não refez melhor");

  printf("E a pessoa sai durante a de 480p: na volta já começa em 480p\n");
  NSURL *left = link(@"saiu-em-480");
  NSString *leftKey = [KeyconSmartVideo keyForURL:left];
  ready = prepare(tempCopy(small), left, YES, YES, ^{
    memoria = 4 << 20;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.2 * NSEC_PER_SEC)), dispatch_get_global_queue(0, 0), ^{
      memoria = sobra;
      // Cada forma fica anotada assim que começa
      for (int i = 0; i < 1000 && [KeyconSmartVideo markOf:leftKey] != 3; i++) [NSThread sleepForTimeInterval:0.02];
      [KeyconSmartVideo interruptAll];
    });
  }, nil, &err, &t);
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"não parou em 480p");
  check([KeyconSmartVideo markOf:leftKey] == 2, @"esqueceu que em 720p faltou memória");
  KeyconVideoRemove([KeyconSmartVideo keptSourceForURL:left]);

  printf("E a pessoa cancela enquanto a memória é liberada\n");
  ready = prepare(tempCopy(small), link(@"espera"), YES, YES, ^{
    memoria = 4 << 20;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.3 * NSEC_PER_SEC)), dispatch_get_global_queue(0, 0), ^{ [KeyconSmartVideo cancelAll]; });
  }, nil, &err, &t);
  memoria = sobra;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorCancelled), err.localizedDescription ?: @"não cancelou");
  check(sources() == 0 && filesIn(@"smart-video-tmp") == 0, @"o vídeo ficou no disco");

  printf("Nenhuma forma dá certo com um vídeo acima do limite: não vai nada, e o próximo toque tenta de novo\n");
  NSURL *whole = link(@"grande-demais");
  NSString *wholeKey = [KeyconSmartVideo keyForURL:whole];
  memoria = 4 << 20;
  ready = prepare(tempCopy(small), whole, YES, YES, nil, &info, &err, &t);
  memoria = sobra;
  falhaIPhone = 0;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorFailed) && t.secs < 10, @"mandou um vídeo acima do limite, ou demorou");
  check([KeyconSmartVideo markOf:wholeKey] == 0 && [stateOf(whole) isEqual:@"missing"], @"o próximo toque não tentaria de novo");
  kept = [KeyconSmartVideo keptSourceForURL:whole];
  check(kept != nil, @"o próximo envio baixaria de novo");
  if (kept) {
    ready = prepare(kept, whole, YES, YES, nil, &info, &err, &t);
    check(smaller(ready, info) && [lastWay() isEqual:@"iPhone"], err.localizedDescription ?: @"o segundo toque não deu certo");
  }

  printf("Nenhuma forma dá certo com um que já cabe (só o som não era o ideal): vai o original, e o app refaz\n");
  NSURL *fine = link(@"original");
  NSString *fineKey = [KeyconSmartVideo keyForURL:fine], *fineHash = hashOf(pcm);
  falhaIPhone = KeyconVideoErrorFailed;
  memoria = 4 << 20;
  ready = prepare(tempCopy(pcm), fine, YES, YES, nil, &info, &err, &t);
  memoria = sobra;
  falhaIPhone = 0;
  check(ready && !err && [hashOf(ready) isEqual:fineHash] && t.secs < 10, err.localizedDescription ?: @"não é o original, ou demorou");
  check([KeyconSmartVideo markOf:fineKey] == 4, @"não anotou que nenhuma serve");
  // Na vez seguinte vai na hora, mesmo com o iPhone quase cheio, e a anotação vence 24 h depois da falha
  NSURL *fineMark = [KeyconSmartVideo file:fineKey ext:@"mark"];
  NSDate *earlier = [NSDate dateWithTimeIntervalSinceNow:-20 * 60 * 60];
  [[NSFileManager defaultManager] setAttributes:@{NSFileModificationDate : earlier} ofItemAtPath:fineMark.path error:nil];
  espaco = 110 << 20;
  ready = prepare(ready, fine, YES, YES, nil, &info, &err, &t);
  espaco = 0;
  check(ready && [hashOf(ready) isEqual:fineHash] && t.secs < 2, err.localizedDescription ?: @"tentou de novo o que já não deu");
  NSDate *marked = [[NSFileManager defaultManager] attributesOfItemAtPath:fineMark.path error:nil].fileModificationDate;
  check(marked && fabs([marked timeIntervalSinceDate:earlier]) < 60, @"renovou as 24 h da anotação");
  ready = prepare(ready, fine, YES, NO, nil, &info, &err, &t);
  check(smaller(ready, info) && [stateOf(fine) isEqual:@"ready"], @"o app não fez a versão menor");
  check([KeyconSmartVideo markOf:fineKey] == 0 && sources() == 0, @"a anotação ou o vídeo baixado ficou");

  printf("O iPhone não deixa converter, com o teclado na tela: não vai nada acima do limite. Fora da tela: espera a volta\n");
  falhaIPhone = falhaTeclado = KeyconVideoErrorInterrupted;
  ready = prepare(tempCopy(small), link(@"recusa"), YES, YES, nil, &info, &err, &t);
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorFailed) && t.secs < 12, err.localizedDescription ?: @"mandou acima do limite, ou demorou");
  KeyconVideoRemove([KeyconSmartVideo keptSourceForURL:link(@"recusa")]);
  NSURL *away = link(@"fora-da-tela");
  KeyconSmartVideo.isOnScreen = NO;
  ready = prepare(tempCopy(small), away, YES, YES, nil, &info, &err, &t);
  KeyconSmartVideo.isOnScreen = YES;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"não esperou o teclado voltar");
  KeyconSmartVideo.isOnScreen = NO;
  voltou = YES;
  ready = prepare([KeyconSmartVideo keptSourceForURL:away], away, YES, YES, nil, &info, &err, &t);
  voltou = NO;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"começou fora da tela: achou que o iPhone recusou");
  saiuEVoltou = YES;
  ready = prepare([KeyconSmartVideo keptSourceForURL:away], away, YES, YES, nil, &info, &err, &t);
  saiuEVoltou = NO;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"a pessoa saiu e já voltou: achou que o iPhone recusou");
  KeyconSmartVideo.isOnScreen = NO;
  KeyconSmartVideo.isOnScreen = YES;
  ready = prepare([KeyconSmartVideo keptSourceForURL:away], away, YES, YES, nil, &info, &err, &t);
  falhaIPhone = falhaTeclado = 0;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted), @"o teclado mal voltou: achou que o iPhone recusou");
  check([KeyconSmartVideo markOf:[KeyconSmartVideo keyForURL:away]] == 0, @"culpou a forma de converter");
  kept = [KeyconSmartVideo keptSourceForURL:away];
  check(kept != nil, @"não guardou o vídeo baixado");
  KeyconVideoRemove(kept);

  printf("A primeira versão passa do limite e a pessoa sai na segunda: a grande demais não fica valendo\n");
  void (^setLimit)(double) = ^(double mb) {
    [module setConfig:mb copyMode:@"auto" resolver:^(id r) {} rejecter:^(NSString *c, NSString *m, NSError *e) {}];
  };
  NSURL *second = link(@"sai-na-segunda");
  setLimit(5);
  grandeDemais = 2;
  ready = prepare(tempCopy(small), second, YES, YES, nil, &info, &err, &t);
  KeyconSmartVideo.isOnScreen = YES;
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorInterrupted) && !sai, err.localizedDescription ?: @"guardou a versão grande demais");
  kept = [KeyconSmartVideo keptSourceForURL:second];
  check(kept != nil, @"não guardou o vídeo baixado");
  if (kept) {
    // E se ela ficar: a segunda, menor, é a que vale
    grandeDemais = 1;
    ready = prepare(kept, second, YES, YES, nil, &info, &err, &t);
    check(smaller(ready, info) && side(info) == 540, err.localizedDescription ?: @"na volta, não coube");
    check([[KeyconSmartVideo reportEntries].lastObject[@"attempts"] intValue] == 2, @"a primeira versão coube: o caso não testou nada");
  }
  setLimit(24);

  printf("O serviço do iPhone aceita e nunca responde: o teclado converte sozinho, no mesmo envio\n");
  // O teclado acabou de "voltar para a tela" num caso acima, e nos primeiros 2 s uma parada não conta como recusa
  [NSThread sleepForTimeInterval:2.5];
  calado = YES;
  ready = prepare(tempCopy(small), link(@"calado"), YES, YES, nil, &info, &err, &t);
  calado = NO;
  check(smaller(ready, info) && [lastWay() isEqual:@"720p"], err.localizedDescription ?: lastWay());

  printf("E nem os quadros chegam: não vai nada acima do limite, e o envio seguinte não fica preso\n");
  calado = travado = YES;
  ready = prepare(tempCopy(small), link(@"travado"), YES, YES, nil, &info, &err, &t);
  check(!ready && KeyconVideoIsError(err, KeyconVideoErrorFailed) && t.secs < 80, err.localizedDescription ?: @"mandou acima do limite, ou demorou");
  KeyconVideoRemove([KeyconSmartVideo keptSourceForURL:link(@"travado")]);
  calado = travado = NO;
  ready = prepare(tempCopy(small), link(@"depois"), YES, YES, nil, &info, &err, &t);
  check(smaller(ready, info) && [lastWay() isEqual:@"iPhone"], err.localizedDescription ?: lastWay());

  printf("Teclado fechado pelo iPhone no meio: na próxima vez, a forma seguinte\n");
  NSURL *killed = link(@"fechado");
  NSString *key = [KeyconSmartVideo keyForURL:killed];
  void (^closeKeyboard)(NSInteger) = ^(NSInteger tried) {
    [KeyconSmartVideo keepSource:tempCopy(small) key:key];
    [KeyconSmartVideo mark:key tried:tried];
    [key writeToURL:[KeyconSmartVideo unfinishedFile] atomically:NO encoding:NSUTF8StringEncoding error:nil];
  };
  closeKeyboard(1);
  // A memória do último instante, que o teclado grava enquanto converte, tem de chegar ao relatório
  [[@"{\"freeMB\":31,\"minFreeMB\":4,\"seconds\":12.3}" dataUsingEncoding:NSUTF8StringEncoding] writeToURL:[KeyconSmartVideo lastMomentFile] atomically:NO];
  check([KeyconSmartVideo takeUnfinished] && ![KeyconSmartVideo takeUnfinished], @"não avisou (uma vez) para tocar de novo");
  NSDictionary *closed = [KeyconSmartVideo reportEntries].lastObject;
  check([closed[@"step"] isEqual:@"closed"] && [closed[@"way"] isEqual:@"iPhone"] && [closed[@"minFreeMB"] intValue] == 4, closed.description);
  BOOL (^exists)(NSURL *) = ^BOOL(NSURL *file) { return [[NSFileManager defaultManager] fileExistsAtPath:file.path]; };
  prepare([KeyconSmartVideo keptSourceForURL:killed], killed, YES, YES, ^{
    NSData *json = [NSData dataWithContentsOfURL:[KeyconSmartVideo lastMomentFile]];
    NSDictionary *moment = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
    check(moment[@"freeMB"] && moment[@"seconds"], @"não gravou o último instante");
    check(!exists([KeyconSmartVideo awayFile]), @"com o teclado na tela, anotou que saiu");
    KeyconSmartVideo.isOnScreen = NO;
    check(exists([KeyconSmartVideo awayFile]), @"não anotou que saiu da tela");
    KeyconSmartVideo.isOnScreen = YES;
    check(!exists([KeyconSmartVideo awayFile]), @"voltou, e a anotação de que saiu ficou");
    KeyconSmartVideo.isOnScreen = NO;
    [KeyconSmartVideo interruptAll];
  }, nil, &err, &t);
  check(!exists([KeyconSmartVideo awayFile]) && !exists([KeyconSmartVideo unfinishedFile]), @"parou direito, e a anotação ficou");
  KeyconSmartVideo.isOnScreen = YES;
  check([KeyconSmartVideo markOf:key] == 1, @"a pessoa saiu, e esqueceu que o teclado fechou");
  // Em cada forma: a que vem depois dela, e o tamanho que sai
  NSArray *next = @[ @[ @"720p", @720 ], @[ @"480p", @480 ], @[ @"iPhone, de novo", @540 ] ];
  for (NSInteger tried = 1; tried <= 3; tried++) {
    closeKeyboard(tried);
    ready = prepare([KeyconSmartVideo keptSourceForURL:killed], killed, YES, YES, nil, &info, &err, &t);
    check(smaller(ready, info) && [lastWay() isEqual:next[tried - 1][0]] && side(info) == [next[tried - 1][1] integerValue],
          [NSString stringWithFormat:@"depois da forma %ld: %@ em %ldp", (long)tried, lastWay(), (long)side(info)]);
    check([KeyconSmartVideo markOf:key] == 0 && ![KeyconSmartVideo takeUnfinished], @"a anotação ficou, ou avisou depois de pronto");
    if (tried < 3) [KeyconSmartVideo removeReady:key];
  }

  printf("Fechado com o teclado fora da tela: a forma não teve culpa, e é a mesma na próxima vez\n");
  NSURL *outside = link(@"fechado-fora");
  NSString *outsideKey = [KeyconSmartVideo keyForURL:outside];
  for (int round = 0; round < 3; round++) {
    [KeyconSmartVideo keepSource:tempCopy(small) key:outsideKey];
    [KeyconSmartVideo mark:outsideKey tried:1];
    [outsideKey writeToURL:[KeyconSmartVideo unfinishedFile] atomically:NO encoding:NSUTF8StringEncoding error:nil];
    [[NSData data] writeToURL:[KeyconSmartVideo awayFile] atomically:NO];
    check([KeyconSmartVideo takeUnfinished], @"não avisou para tocar de novo");
    check([[KeyconSmartVideo reportEntries].lastObject[@"away"] boolValue], @"o relatório não diz que foi fora da tela");
    check([KeyconSmartVideo markOf:outsideKey] == 0 && !exists([KeyconSmartVideo awayFile]), @"culpou a forma");
  }
  ready = prepare([KeyconSmartVideo keptSourceForURL:outside], outside, YES, YES, nil, &info, &err, &t);
  check(ready && [lastWay() isEqual:@"iPhone"], lastWay());
  [KeyconSmartVideo removeReady:outsideKey];

  printf("A mesma forma fecha o teclado duas vezes: os outros vídeos já começam na seguinte\n");
  NSURL *other = link(@"outro");
  ready = prepare(tempCopy(small), other, YES, YES, nil, &info, &err, &t);
  check(ready && [lastWay() isEqual:@"iPhone"] && ![KeyconSmartVideo closesKeyboard:1], @"uma vez só já tirou a forma");
  [KeyconSmartVideo removeReady:[KeyconSmartVideo keyForURL:other]];
  [KeyconSmartVideo removeReady:key];
  closeKeyboard(1);
  check([KeyconSmartVideo takeUnfinished] && [KeyconSmartVideo closesKeyboard:1], @"não contou a segunda vez");
  KeyconVideoRemove([KeyconSmartVideo keptSourceForURL:killed]);
  ready = prepare(tempCopy(small), other, YES, YES, nil, &info, &err, &t);
  check(smaller(ready, info) && [lastWay() isEqual:@"720p"], lastWay());
  check([[KeyconSmartVideo reportEntries].lastObject[@"skipped"] isEqual:@"iPhone"], @"o relatório não diz que pulou");
  void (^closedAt)(NSTimeInterval) = ^(NSTimeInterval ago) {
    [[NSFileManager defaultManager] setAttributes:@{NSFileModificationDate : [NSDate dateWithTimeIntervalSinceNow:-ago]}
                                     ofItemAtPath:[KeyconSmartVideo closedFile].path error:nil];
  };
  closedAt(8 * 24 * 60 * 60);
  check(![KeyconSmartVideo closesKeyboard:1], @"uma semana depois, ainda pula a forma");
  closedAt(0);
  check([KeyconSmartVideo closesKeyboard:1], @"a data não voltou");
  // As que fecham são as de baixo: a primeira continua valendo para todos
  [@"2233" writeToURL:[KeyconSmartVideo closedFile] atomically:YES encoding:NSUTF8StringEncoding error:nil];
  [KeyconSmartVideo removeReady:[KeyconSmartVideo keyForURL:other]];
  ready = prepare(tempCopy(small), other, YES, YES, nil, &info, &err, &t);
  check(smaller(ready, info) && [lastWay() isEqual:@"iPhone"], lastWay());
  // E sem nenhuma, o iPhone tenta de novo na resolução menor: acima do limite, o original não vai
  [@"11223344" writeToURL:[KeyconSmartVideo closedFile] atomically:YES encoding:NSUTF8StringEncoding error:nil];
  ready = prepare(tempCopy(small), link(@"sem-forma"), YES, YES, nil, &info, &err, &t);
  check(smaller(ready, info) && [lastWay() isEqual:@"iPhone, de novo"], err.localizedDescription ?: lastWay());
  [@"11" writeToURL:[KeyconSmartVideo closedFile] atomically:YES encoding:NSUTF8StringEncoding error:nil];

  // As anotações de outra versão não valem mais. A 1.0.169 gravava só o número, e mandava abrir o app
  NSString *old = [KeyconSmartVideo keyForURL:link(@"antigo")];
  for (NSString *text in @[ @"480", @"169 2" ]) {
    [text writeToURL:[KeyconSmartVideo file:old ext:@"mark"] atomically:NO encoding:NSUTF8StringEncoding error:nil];
    check([KeyconSmartVideo markOf:old] == 0, [@"ainda vale: " stringByAppendingString:text]);
  }

  printf("Estados e troca do limite\n");
  NSArray *urls = @[ final, remote.absoluteString, @"https://r2.teste/casos/nunca.mp4" ];
  NSArray *states = call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module states:urls resolver:a rejecter:b]; });
  check([states isEqual:(@[ @"ready", @"reduced", @"missing" ])], [NSString stringWithFormat:@"estados: %@", [states componentsJoinedByString:@", "]]);
  [KeyconSmartVideo mark:key tried:2];
  [module setConfig:24 copyMode:@"file" resolver:^(id r) {} rejecter:^(NSString *c, NSString *m, NSError *e) {}];
  check([[KeyconSmartVideo copyMode] isEqual:@"file"], @"modo de cópia");
  check([KeyconSmartVideo markOf:key] == 2, @"a anotação saiu sem o limite mudar");
  [module setConfig:20 copyMode:@"file" resolver:^(id r) {} rejecter:^(NSString *c, NSString *m, NSError *e) {}];
  check([KeyconSmartVideo markOf:key] == 0, @"a anotação de outro limite ficou");
  check([KeyconSmartVideo readyFileForURL:remote] == nil, @"usou o vídeo feito para outro limite");
  check([KeyconSmartVideo readyFileForURL:[NSURL URLWithString:final]] != nil, @"o vídeo que cabe como está deveria valer em outro limite");

  NSDictionary *report = call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module getReport:a rejecter:b]; });
  check([report[@"entries"] count] >= 4, @"relatório vazio");
  call(^(RCTPromiseResolveBlock a, RCTPromiseRejectBlock b) { [module clearCache:a rejecter:b]; });
  check([KeyconSmartVideo readyFileForURL:[NSURL URLWithString:final]] == nil && sources() == 0, @"Apagar vídeos prontos deixou algum");
  check(![KeyconSmartVideo closesKeyboard:1], @"Apagar vídeos prontos não recomeçou do zero");
  printf("Relatório: %s\n", [[[NSString alloc] initWithData:[NSJSONSerialization dataWithJSONObject:report[@"entries"] options:0 error:nil] encoding:NSUTF8StringEncoding] UTF8String]);
}

int main(int argc, const char **argv) {
  @autoreleasepool {
    // Cada linha sai na hora: se a parte for encerrada no meio, dá para ver até onde foi
    setvbuf(stdout, NULL, _IOLBF, 0);
    method_exchangeImplementations(
        class_getInstanceMethod([NSFileManager class], @selector(containerURLForSecurityApplicationGroupIdentifier:)),
        class_getInstanceMethod([NSFileManager class], @selector(teste_container:)));
    method_setImplementation(class_getClassMethod([KeyconSmartVideo class], @selector(defaults)), (IMP)testeAjustes);
    troca([KeyconVideoEncoder class], @selector(encode:to:plan:duration:lean:run:onFrame:), @selector(teste_encode:to:plan:duration:lean:run:onFrame:));
    troca([KeyconVideoEncoder class], @selector(export:to:plan:limit:run:onFrame:), @selector(teste_export:to:plan:limit:run:onFrame:));
    troca([KeyconSmartVideo class], @selector(freeBytes:), @selector(teste_freeBytes:));
    troca([KeyconVideoEncoder class], @selector(stuckAfter), @selector(teste_stuckAfter));
    method_exchangeImplementations(
        class_getInstanceMethod([AVAssetReaderOutput class], @selector(copyNextSampleBuffer)),
        class_getInstanceMethod([AVAssetReaderOutput class], @selector(teste_copyNextSampleBuffer)));
    method_exchangeImplementations(
        class_getInstanceMethod([AVAssetExportSession class], @selector(exportAsynchronouslyWithCompletionHandler:)),
        class_getInstanceMethod([AVAssetExportSession class], @selector(teste_exportAsynchronouslyWithCompletionHandler:)));
    NSURL *(^path)(int) = ^(int i) { return [NSURL fileURLWithPath:@(argv[i])]; };
    KeyconSmartVideo *module = [KeyconSmartVideo new];
    double limit = strcmp(argv[1], "videos") == 0 ? atof(argv[4]) : 24;
    [module setConfig:limit copyMode:@"auto" resolver:^(id r) {} rejecter:^(NSString *c, NSString *m, NSError *e) {}];
    // "sozinho": o serviço do iPhone não ajuda, e quem converte é o próprio teclado
    BOOL alone = argc > 5 && strcmp(argv[5], "sozinho") == 0;
    if (alone) falhaIPhone = KeyconVideoErrorFailed;
    if (strcmp(argv[1], "videos") == 0) runVideos(path(2), path(3), limit, alone || (argc > 5 && strcmp(argv[5], "teclado") == 0));
    else if (strcmp(argv[1], "sons") == 0) runSounds(path(2), path(3));
    else runCases(path(2), path(3), path(4), path(5));
    printf(bad ? "RESULTADO: %d falha(s)\n" : "RESULTADO: tudo certo\n", bad);
    return bad ? 1 : 0;
  }
}
