#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

@interface Formas : NSObject

/// Converte de uma forma só: "iphone" (o serviço do iPhone), "720" e "480" (o teclado, com pouca memória)
/// ou "1.0.169" (o teclado, como era). O resumo diz se deu certo, o tamanho e o motivo da falha.
+ (void)converte:(NSURL *)video
           forma:(NSString *)forma
          limite:(long long)limite
          quadro:(void (^)(double fracao))quadro
             fim:(void (^)(NSString *resumo))fim;

@end

NS_ASSUME_NONNULL_END
