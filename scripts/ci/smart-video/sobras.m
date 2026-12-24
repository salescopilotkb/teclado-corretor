// Só no ramo de teste: o pedaço de um download cancelado sai do disco, e o que vai ser retomado fica.
#import <Foundation/Foundation.h>
#import "KeyconSmartVideo.h"

// Ver stubs-mac/os/proc.h
size_t testeMemoriaLivre(void) { return 1024u << 20; }

static NSString *temp(NSString *nome) { return [NSTemporaryDirectory() stringByAppendingPathComponent:nome]; }

static NSSet<NSString *> *pedacos(void) {
  NSMutableSet *r = [NSMutableSet set];
  for (NSString *n in [NSFileManager.defaultManager contentsOfDirectoryAtPath:NSTemporaryDirectory() error:nil]) {
    if ([n hasPrefix:@"CFNetworkDownload_"]) [r addObject:n];
  }
  return r;
}

static long long tamanho(NSString *nome) {
  if (![NSFileManager.defaultManager fileExistsAtPath:temp(nome)]) return -1;
  return (long long)[NSFileManager.defaultManager attributesOfItemAtPath:temp(nome) error:nil].fileSize;
}

static void envelhece(NSString *nome, double segundos) {
  [NSFileManager.defaultManager setAttributes:@{NSFileModificationDate : [NSDate dateWithTimeIntervalSinceNow:-segundos]} ofItemAtPath:temp(nome) error:nil];
}

static int falhas = 0;
static void confere(BOOL certo, NSString *oque) {
  printf("%s %s\n", certo ? "OK    " : "FALHOU", oque.UTF8String);
  if (!certo) falhas++;
}

/** Espera chegar mais de `bytes` e devolve o nome do pedaço novo. */
static NSString *espera(NSURLSessionDownloadTask *t, long long bytes, NSSet *antes) {
  for (int i = 0; i < 600 && t.countOfBytesReceived < bytes; i++) usleep(100000);
  NSMutableSet *novos = [pedacos() mutableCopy];
  [novos minusSet:antes];
  if (novos.count != 1) printf("       pedaços novos: %d\n", (int)novos.count);
  return novos.anyObject ?: @"nenhum";
}

static void guarda(NSURLSessionDownloadTask *t, NSURL *url) {
  dispatch_semaphore_t s = dispatch_semaphore_create(0);
  [t cancelByProducingResumeData:^(NSData *d) { [KeyconSmartVideo keepPart:d forURL:url]; dispatch_semaphore_signal(s); }];
  dispatch_semaphore_wait(s, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC));
}

int main(int argc, char **argv) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IONBF, 0);
    NSURL *a = [NSURL URLWithString:[@(argv[1]) stringByAppendingString:@"arrasta/20.mp4"]];
    NSURL *b = [NSURL URLWithString:[@(argv[1]) stringByAppendingString:@"arrasta/20.mp4?b"]];
    NSURLSession *s = [NSURLSession sessionWithConfiguration:NSURLSessionConfiguration.ephemeralSessionConfiguration];
    void (^nada)(NSURL *, NSURLResponse *, NSError *) = ^(NSURL *l, NSURLResponse *r, NSError *e) {};

    // O arquivo do pedaço nasce junto com o download, antes do resume
    NSSet *antes = pedacos();
    NSURLSessionDownloadTask *t = [s downloadTaskWithURL:a completionHandler:nada];
    [t resume];
    NSString *deA = espera(t, 1000000, antes);
    guarda(t, a);
    printf("       A parou com %lld bytes em %s\n", tamanho(deA), deA.UTF8String);
    confere(tamanho(deA) > 0, @"A, guardado para continuar, está no disco");

    antes = pedacos();
    t = [s downloadTaskWithURL:b completionHandler:nada];
    [t resume];
    NSString *deB = espera(t, 1000000, antes);
    printf("       B com %lld bytes em %s\n", tamanho(deB), deB.UTF8String);
    BOOL tinha = tamanho(deB) > 0;
    [KeyconSmartVideo discard:t];
    usleep(700000);
    confere(tinha && ![pedacos() containsObject:deB], @"B, cancelado, saiu do disco");
    confere([pedacos() containsObject:deA], @"A continua lá");

    // Um pedaço esquecido há 3 minutos; e o de A, sem dados novos desde ontem, que alguém ainda vai continuar
    [[NSMutableData dataWithLength:1000] writeToFile:temp(@"CFNetworkDownload_velho.tmp") atomically:YES];
    envelhece(@"CFNetworkDownload_velho.tmp", 3 * 60);
    envelhece(deA, 25 * 60 * 60);
    // Uma parte que não dá para ler: na dúvida, não apaga nada
    [KeyconSmartVideo keepPart:[@"lixo" dataUsingEncoding:NSUTF8StringEncoding] forURL:b];
    [KeyconSmartVideo dropLooseParts];
    confere([pedacos() containsObject:@"CFNetworkDownload_velho.tmp"], @"com uma parte ilegível, não apagou nada");
    [KeyconSmartVideo takePartForURL:b];
    [KeyconSmartVideo dropLooseParts];
    confere(![pedacos() containsObject:@"CFNetworkDownload_velho.tmp"], @"o esquecido saiu, mesmo com A esperando");
    confere([pedacos() containsObject:deA], @"A, parado desde ontem mas esperando para continuar, ficou");

    long long parou = tamanho(deA);
    NSData *parte = [KeyconSmartVideo takePartForURL:a];
    confere(parte != nil, @"a parte de A foi devolvida");
    if (!parte) return 1;
    t = [s downloadTaskWithResumeData:parte completionHandler:nada];
    [t resume];
    for (int i = 0; i < 300 && t.countOfBytesReceived <= parou; i++) usleep(100000);
    printf("       A continuou: %lld → %lld, resposta %ld\n", parou, t.countOfBytesReceived, (long)((NSHTTPURLResponse *)t.response).statusCode);
    confere(((NSHTTPURLResponse *)t.response).statusCode == 206 && t.countOfBytesReceived > parou, @"A continuou de onde parou");

    // Agora ninguém espera: o que está parado há 3 minutos é sobra, e o que acabou de parar fica
    __block NSData *solto = nil;
    dispatch_semaphore_t fim = dispatch_semaphore_create(0);
    [t cancelByProducingResumeData:^(NSData *d) { solto = d; dispatch_semaphore_signal(fim); }];
    dispatch_semaphore_wait(fim, dispatch_time(DISPATCH_TIME_NOW, 5 * NSEC_PER_SEC));
    [[NSMutableData dataWithLength:1000] writeToFile:temp(@"CFNetworkDownload_sobra.tmp") atomically:YES];
    envelhece(@"CFNetworkDownload_sobra.tmp", 3 * 60);
    [KeyconSmartVideo dropLooseParts];
    confere(![pedacos() containsObject:@"CFNetworkDownload_sobra.tmp"], @"sem nada esperando, a sobra de 3 minutos saiu");
    confere([pedacos() containsObject:deA], @"o que acabou de parar ficou");
    [KeyconSmartVideo dropPart:solto];
    confere(![pedacos() containsObject:deA], @"dropPart apagou o pedaço certo");
    [KeyconSmartVideo dropPart:nil];
    [KeyconSmartVideo dropPart:[@"lixo" dataUsingEncoding:NSUTF8StringEncoding]];
    printf("%s\n", falhas ? "SOBRAS: FALHOU" : "SOBRAS: TUDO CERTO");
  }
  return falhas;
}
