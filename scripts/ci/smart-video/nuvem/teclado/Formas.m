#import "Formas.h"

#import "KeyconVideoEncoder.h"

@implementation Formas

+ (void)converte:(NSURL *)video
           forma:(NSString *)forma
          limite:(long long)limite
          quadro:(void (^)(double))quadro
             fim:(void (^)(NSString *))fim {
  dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
    NSString *resumo = nil;
    @autoreleasepool {
      NSDictionary *origem = [KeyconVideoEncoder analyze:video];
      BOOL iphone = [forma isEqualToString:@"iphone"], antiga = [forma isEqualToString:@"1.0.169"];
      double lado = [forma isEqualToString:@"480"] ? 480 : 720;
      KeyconVideoPlan plano = [KeyconVideoEncoder planFor:origem target:limite ceiling:DBL_MAX maxShort:lado];
      NSURL *saida = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"forma.mp4"];
      KeyconVideoRun *vez = [KeyconVideoRun new];
      KeyconVideoFrame cada = ^NSError *(double fracao) {
        quadro(fracao);
        return nil;
      };
      NSError *erro = iphone ? [KeyconVideoEncoder export:video to:saida plan:plano limit:limite run:vez onFrame:cada]
                             : [KeyconVideoEncoder encode:video
                                                       to:saida
                                                     plan:plano
                                                 duration:[origem[@"duration"] doubleValue]
                                                     lean:!antiga
                                                      run:vez
                                                  onFrame:cada];
      if (erro) {
        resumo = [NSString stringWithFormat:@"FALHOU %ld %@", (long)erro.code, KeyconVideoCauseOf(erro) ?: @""];
      } else {
        NSDictionary *feito = [KeyconVideoEncoder analyze:saida];
        resumo = [NSString stringWithFormat:@"ok %.1f MB %@x%@ %.0f qps%@", [feito[@"size"] doubleValue] / 1048576, feito[@"width"], feito[@"height"],
                                            [feito[@"fps"] doubleValue], [KeyconVideoEncoder isIntact:feito source:origem] ? @"" : @" ESTRAGADO"];
      }
      KeyconVideoRemove(saida);
    }
    fim(resumo);
  });
}

@end
