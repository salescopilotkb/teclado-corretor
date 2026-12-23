// Teste do KeyconSmartVideo (ver run.sh): prepara cada vídeo como o app e o teclado fazem.
//   main <pasta dos vídeos> <pasta de saída> <limite MB> [app|teclado]
#import <CommonCrypto/CommonDigest.h>
#import <Foundation/Foundation.h>
#import <mach/mach.h>
#import <objc/runtime.h>
#import "KeyconSmartVideo.h"

@interface KeyconSmartVideo (Teste)
- (void)setConfig:(double)limitMB copyMode:(NSString *)mode resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
@end

@interface NSFileManager (Teste)
@end
@implementation NSFileManager (Teste)
// Sem App Group na linha de comando: usa a pasta de cache comum
- (NSURL *)teste_container:(NSString *)group { return nil; }
@end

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

int main(int argc, const char **argv) {
  @autoreleasepool {
    method_exchangeImplementations(
        class_getInstanceMethod([NSFileManager class], @selector(containerURLForSecurityApplicationGroupIdentifier:)),
        class_getInstanceMethod([NSFileManager class], @selector(teste_container:)));
    NSFileManager *fm = [NSFileManager defaultManager];
    NSURL *dir = [NSURL fileURLWithPath:@(argv[1]) isDirectory:YES], *out = [NSURL fileURLWithPath:@(argv[2]) isDirectory:YES];
    double limitMB = atof(argv[3]);
    BOOL keyboard = argc > 4 && strcmp(argv[4], "teclado") == 0;
    [[KeyconSmartVideo new] setConfig:limitMB copyMode:@"auto" resolver:^(id r) {} rejecter:^(NSString *c, NSString *m, NSError *e) {}];
    __block int bad = 0;
    void (^check)(BOOL, NSString *) = ^(BOOL ok, NSString *what) {
      if (!ok) { bad++; printf("    FALHOU: %s\n", what.UTF8String); }
    };
    for (NSURL *file in [[fm contentsOfDirectoryAtURL:dir includingPropertiesForKeys:nil options:0 error:nil]
             sortedArrayUsingComparator:^(NSURL *a, NSURL *b) { return [a.lastPathComponent compare:b.lastPathComponent]; }]) {
      NSString *name = file.lastPathComponent;
      BOOL broken = [name containsString:@"quebrado"], asIs = [name containsString:@"serve"];
      NSString *before = hashOf(file);
      NSDictionary *src = [KeyconSmartVideo analyzeFile:file];
      NSURL *remote = [NSURL URLWithString:[NSString stringWithFormat:@"https://r2.teste/locker/%f/%@?X-Amz-Signature=um", limitMB, name]];
      NSDate *start = [NSDate date];
      dispatch_semaphore_t sem = dispatch_semaphore_create(0);
      __block NSURL *ready; __block NSDictionary *info; __block NSError *err; __block int steps = 0;
      [KeyconSmartVideo prepareFile:file remote:remote consume:NO lowMemory:keyboard progress:^(double f) { steps++; }
                         completion:^(NSURL *r, NSDictionary *i, NSError *e) { ready = r; info = i; err = e; dispatch_semaphore_signal(sem); }];
      dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
      double secs = -[start timeIntervalSinceNow];
      printf("%-26s %7.1f MB %4.0fx%-4.0f %s %5.0fs", name.UTF8String, [src[@"size"] doubleValue] / 1048576, [src[@"width"] doubleValue],
             [src[@"height"] doubleValue], [src[@"videoCodec"] UTF8String] ?: "----", [src[@"duration"] doubleValue]);
      if (ready) {
        printf("  ->  %5.1f MB %4.0fx%-4.0f %s %2.0ffps %4.0fk %s em %.0fs (pico %.0f MB)\n", [info[@"size"] doubleValue] / 1048576,
               [info[@"width"] doubleValue], [info[@"height"] doubleValue], [info[@"videoCodec"] UTF8String], [info[@"fps"] doubleValue],
               [info[@"videoBitrate"] doubleValue] / 1000, [info[@"optimized"] boolValue] ? "OTIMIZADO" : "como está", secs, peakMB());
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
      if (!asIs) check([info[@"videoCodec"] isEqual:@"avc1"] && (![info[@"hasAudio"] boolValue] || [info[@"audioCodec"] isEqual:@"aac "]), @"codec");
      if (!asIs) check(steps > 5, @"sem andamento");
      // O link renovado (outra assinatura) acha o mesmo vídeo; outro limite, não (o otimizado)
      NSURL *renewed = [NSURL URLWithString:[remote.absoluteString stringByReplacingOccurrencesOfString:@"=um" withString:@"=dois"]];
      check([[KeyconSmartVideo readyFileForURL:renewed].lastPathComponent isEqual:ready.lastPathComponent], @"não achou no cache");
      [fm removeItemAtURL:[out URLByAppendingPathComponent:name] error:nil];
      [fm copyItemAtURL:ready toURL:[out URLByAppendingPathComponent:[name.stringByDeletingPathExtension stringByAppendingPathExtension:ready.pathExtension]] error:nil];
    }
    printf(bad ? "RESULTADO: %d falha(s)\n" : "RESULTADO: tudo certo\n", bad);
    return bad ? 1 : 0;
  }
}
