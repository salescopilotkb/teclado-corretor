// Experiência (só no ramo de teste): o que o iPhone/Mac devolve quando um download é parado,
// retomado e parado de novo, e onde ficam os pedaços.
#import <Foundation/Foundation.h>

static NSString *pedacos(void) {
  NSMutableArray *r = [NSMutableArray array];
  NSFileManager *fm = NSFileManager.defaultManager;
  for (NSString *n in [fm contentsOfDirectoryAtPath:NSTemporaryDirectory() error:nil]) {
    if (![n hasPrefix:@"CFNetworkDownload"]) continue;
    NSDictionary *a = [fm attributesOfItemAtPath:[NSTemporaryDirectory() stringByAppendingPathComponent:n] error:nil];
    [r addObject:[NSString stringWithFormat:@"%@=%lld", [n substringFromIndex:18], a.fileSize]];
  }
  return r.count ? [r componentsJoinedByString:@" "] : @"nenhum";
}

static NSData *para(NSURLSessionDownloadTask *t) {
  __block NSData *d = nil;
  __block BOOL veio = NO;
  dispatch_semaphore_t s = dispatch_semaphore_create(0);
  [t cancelByProducingResumeData:^(NSData *x) { d = x; veio = YES; dispatch_semaphore_signal(s); }];
  dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC));
  if (!veio) printf("   (a resposta do cancelamento NÃO VEIO em 5 s)\n");
  return d;
}

static long long posicao(NSData *d) {
  if (!d) return -1;
  NSDictionary *p = [NSPropertyListSerialization propertyListWithData:d options:0 format:nil error:nil];
  id n = p[@"NSURLSessionResumeBytesReceived"];
  if (n) return [n longLongValue];
  // Formato novo (NSKeyedArchiver): procura o número no arquivo
  for (id o in p[@"$objects"]) if ([o isKindOfClass:NSDictionary.class] && o[@"NSURLSessionResumeBytesReceived"]) return [o[@"NSURLSessionResumeBytesReceived"] longLongValue];
  return -2;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IONBF, 0);
    NSURL *url = [NSURL URLWithString:[@(argv[1]) stringByAppendingString:@"arrasta/20.mp4"]];
    NSString *liga = @(argv[2]), *desliga = @(argv[3]);
    NSURLSession *s = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration];
    __block NSError *erro = nil;
    __block BOOL fim = NO;
    void (^acaba)(NSURL *, NSURLResponse *, NSError *) = ^(NSURL *l, NSURLResponse *r, NSError *e) {
      erro = e;
      fim = YES;
      NSData *d = e.userInfo[NSURLSessionDownloadTaskResumeData];
      printf("   fim: status %ld, erro %s %ld, dados no erro: %s (posição %lld)\n", (long)((NSHTTPURLResponse *)r).statusCode, e.domain.UTF8String ?: "-", (long)e.code, d ? "sim" : "não", posicao(d));
    };
    printf("pasta: %s\n1. baixa por 4 s e para\n", NSTemporaryDirectory().UTF8String);
    NSURLSessionDownloadTask *t = [s downloadTaskWithURL:url completionHandler:acaba];
    [t resume];
    // O primeiro pedido desta máquina demora: espera chegar 1 MB
    int seg = 0;
    while (t.countOfBytesReceived < 1000000 && seg++ < 60) sleep(1);
    printf("   (%d s)\n", seg);
    printf("   recebidos %lld de %lld, pedaços: %s\n", t.countOfBytesReceived, t.countOfBytesExpectedToReceive, pedacos().UTF8String);
    NSData *r1 = para(t); usleep(300000);
    printf("   dados: %s (posição %lld), pedaços: %s\n", r1 ? "sim" : "NÃO", posicao(r1), pedacos().UTF8String);

    if (!r1) return 1;
    NSData *r = r1;
    for (NSNumber *ms in @[ @0, @20, @300 ]) {
      printf("2. retoma e para %d ms depois\n", ms.intValue);
      t = [s downloadTaskWithResumeData:r completionHandler:acaba];
      [t resume]; usleep(ms.intValue * 1000);
      long long got = t.countOfBytesReceived;
      NSData *novo = para(t); usleep(300000);
      printf("   recebidos %lld, dados: %s (posição %lld), pedaços: %s\n", got, novo ? "sim" : "NÃO", posicao(novo), pedacos().UTF8String);
      if (novo) r = novo;
    }
    printf("3. sem servidor: retoma\n");
    system(desliga.UTF8String); usleep(500000);
    fim = NO; t = [s downloadTaskWithResumeData:r completionHandler:acaba]; [t resume];
    for (int i = 0; i < 100 && !fim; i++) usleep(100000);
    printf("   pedaços: %s\n", pedacos().UTF8String);
    NSData *doErro = erro.userInfo[NSURLSessionDownloadTaskResumeData];
    system(liga.UTF8String); sleep(2);
    for (NSData *d in @[ doErro ?: NSData.data, r ]) {
      printf("4. servidor de volta: retoma dos dados %s\n", d == r ? "de antes" : "que vieram no erro");
      if (!d.length) { printf("   (não vieram)\n"); continue; }
      fim = NO; t = [s downloadTaskWithResumeData:d completionHandler:acaba]; [t resume]; sleep(3);
      printf("   recebidos %lld de %lld, terminou: %s, pedaços: %s\n", t.countOfBytesReceived, t.countOfBytesExpectedToReceive, fim ? "SIM" : "não", pedacos().UTF8String);
      NSData *x = para(t); usleep(300000);
      printf("   dados: %s (posição %lld)\n", x ? "sim" : "NÃO", posicao(x));
    }
    printf("5. download novo, cancelado sem guardar\n");
    NSString *antes = pedacos();
    t = [s downloadTaskWithURL:url completionHandler:acaba]; [t resume]; sleep(2);
    printf("   antes: %s\n   durante: %s\n", antes.UTF8String, pedacos().UTF8String);
    [t cancel]; usleep(500000);
    printf("   depois: %s\n", pedacos().UTF8String);
  }
  return 0;
}
