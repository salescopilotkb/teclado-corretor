// Só no ramo de teste: a conta do espaço livre no app, e o disco que enche no meio do download.
//   espaco <servidor> conta   o pedaço que um download interrompido deixou não conta de novo
//   espaco <servidor> cheio   com a pasta temporária num disco de 40 MB (ver retoma.sh)
#import <Foundation/Foundation.h>
#import <objc/runtime.h>
#import "KeyconSmartVideo.h"
#import "KeyconVideoEncoder.h"

// Ver stubs-mac/os/proc.h
size_t testeMemoriaLivre(void) { return 1024u << 20; }

@interface KeyconSmartVideo (Teste)
- (void)prepareRemote:(NSString *)url size:(double)size urgent:(BOOL)urgent resolver:(RCTPromiseResolveBlock)a rejecter:(RCTPromiseRejectBlock)b;
+ (long long)partBytesForURL:(NSURL *)remote;
+ (void)pauseDownload;
@end

enum { MB = 1 << 20 };

static int falhas = 0;
static void confere(BOOL certo, NSString *oque) {
  printf("%s %s\n", certo ? "OK    " : "FALHOU", oque.UTF8String);
  if (!certo) falhas++;
}

static NSArray<NSString *> *pedacos(void) {
  NSArray *nomes = [NSFileManager.defaultManager contentsOfDirectoryAtPath:NSTemporaryDirectory() error:nil];
  return [nomes filteredArrayUsingPredicate:[NSPredicate predicateWithFormat:@"SELF BEGINSWITH 'CFNetworkDownload_'"]];
}

static long long ocupado(void) {
  long long total = 0;
  for (NSString *nome in pedacos()) total += KeyconVideoFileSize([NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:nome]]);
  return total;
}

/// O espaço livre de mentira: o tamanho do "iPhone" menos os pedaços que estão no disco
static long long tamanho = LLONG_MAX;
static BOOL testeCabe(id self, SEL _cmd, long long bytes) { return tamanho - ocupado() > bytes; }
static void deixaLivre(long long bytes) { tamanho = ocupado() + bytes; }

/** Pede ao app para preparar; `pausa` = sai do app depois de tantos segundos. */
static NSString *pede(NSURL *url, double bytes, double pausa) {
  __block NSString *resposta = nil;
  dispatch_semaphore_t fim = dispatch_semaphore_create(0);
  NSDate *inicio = [NSDate date];
  [[KeyconSmartVideo new] prepareRemote:url.absoluteString size:bytes urgent:YES resolver:^(id valor) {
    resposta = [valor isKindOfClass:NSNull.class] ? @"não deu agora" : [NSString stringWithFormat:@"%@", valor];
    dispatch_semaphore_signal(fim);
  } rejecter:^(NSString *codigo, NSString *mensagem, NSError *erro) {
    resposta = [NSString stringWithFormat:@"%@: %@", codigo, mensagem];
    dispatch_semaphore_signal(fim);
  }];
  if (pausa > 0) {
    usleep((useconds_t)(pausa * 1e6));
    [KeyconSmartVideo pauseDownload];
  }
  if (dispatch_semaphore_wait(fim, dispatch_time(DISPATCH_TIME_NOW, 90 * NSEC_PER_SEC))) resposta = @"SEM RESPOSTA";
  usleep(500000);
  printf("       %s?%s → %s (%.1f s, %lld MB guardados)\n", url.path.UTF8String, url.query.UTF8String ?: "", resposta.UTF8String, -inicio.timeIntervalSinceNow,
         [KeyconSmartVideo partBytesForURL:url] / MB);
  return resposta;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IONBF, 0);
    method_setImplementation(class_getClassMethod(KeyconSmartVideo.class, @selector(isFree:)), (IMP)testeCabe);
    NSString *semEspaco = [NSString stringWithFormat:@"E_SPACE: %@", KeyconVideoMakeError(KeyconVideoErrorNoSpace).localizedDescription];
    NSURL *servidor = [NSURL URLWithString:@(argv[1])];
    NSUInteger antes = pedacos().count;
    if (!strcmp(argv[2], "conta")) {
      NSURL *url = [NSURL URLWithString:@"lento/20.mp4" relativeToURL:servidor].absoluteURL;
      NSURL *outro = [NSURL URLWithString:@"lento/20.mp4?outro" relativeToURL:servidor].absoluteURL;
      long long folga = [KeyconSmartVideo pasteLimitBytes] + 500 * MB;
      pede(url, 20 * MB, 12);
      long long tem = [KeyconSmartVideo partBytesForURL:url];
      confere(tem > 4 * MB && tem < 20 * MB, @"parou no meio, com o pedaço guardado");
      // Só cabe descontando o que já baixou
      deixaLivre(20 * MB - tem + folga + MB);
      confere([pede(url, 20 * MB, 4) isEqualToString:@"não deu agora"], @"com espaço só para o que falta, continuou");
      confere([KeyconSmartVideo partBytesForURL:url] > tem, @"continuou de onde parou");
      deixaLivre(20 * MB + folga - MB);
      confere([pede(outro, 20 * MB, 4) isEqualToString:@"não deu agora"] && [KeyconSmartVideo partBytesForURL:outro] > MB, @"com pouco espaço, o outro vídeo baixou");
      confere([KeyconSmartVideo partBytesForURL:url] == 0 && pedacos().count == antes + 1, @"no lugar do que esperava pela metade");
      deixaLivre(folga / 2);
      confere([pede(outro, 20 * MB, 0) isEqualToString:semEspaco], @"sem espaço nem para o que falta, avisou");
      confere([KeyconSmartVideo partBytesForURL:outro] == 0 && pedacos().count == antes, @"e o pedaço saiu do disco");
    } else {
      confere([pede([NSURL URLWithString:@"semfim/20.mp4" relativeToURL:servidor].absoluteURL, MB, 0) isEqualToString:semEspaco], @"encheu no meio: avisou do espaço");
      confere(pedacos().count == antes, [NSString stringWithFormat:@"não sobrou nada no disco (%d pedaços)", (int)pedacos().count]);
      NSURL *url = [NSURL URLWithString:@"lento/60.mp4" relativeToURL:servidor].absoluteURL;
      pede(url, 60 * MB, 5);
      confere([KeyconSmartVideo partBytesForURL:url] > 4 * MB, @"parou no meio, com o pedaço guardado");
      confere([pede(url, 60 * MB, 0) isEqualToString:semEspaco], @"continuando, encheu no meio: avisou do espaço");
      confere(pedacos().count == antes, [NSString stringWithFormat:@"não sobrou nada no disco (%d pedaços)", (int)pedacos().count]);
    }
    printf("%s\n", falhas ? "ESPAÇO: FALHOU" : "ESPAÇO: TUDO CERTO");
  }
  return falhas;
}
