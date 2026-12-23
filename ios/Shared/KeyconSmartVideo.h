// KeyconSmartVideo (iOS) — vídeos prontos para colar na conversa, no APP e no TECLADO.
// Ver KeyconSmartVideo.m.
#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>

NS_ASSUME_NONNULL_BEGIN

typedef void (^KeyconVideoProgress)(double fraction);
/// `ready` = o arquivo pronto (no cache do App Group); `info` = a análise dele.
typedef void (^KeyconVideoReady)(NSURL *_Nullable ready, NSDictionary<NSString *, id> *_Nullable info, NSError *_Nullable error);

@interface KeyconSmartVideo : NSObject <RCTBridgeModule>

/// Tamanho máximo do vídeo que o teclado cola (ajuste em Configurações do teclado).
+ (long long)pasteLimitBytes;

/// Como o vídeo vai para a área de transferência: "auto", "data" (na memória) ou "file" (por arquivo).
+ (NSString *)copyMode;

/// A versão já preparada deste vídeo (nil = ainda não tem, ou foi feita para outro limite).
+ (nullable NSURL *)readyFileForURL:(NSURL *)remote NS_SWIFT_NAME(readyFile(for:));

/// O vídeo já baixado, de uma preparação que o iPhone interrompeu (nil = precisa baixar).
+ (nullable NSURL *)keptSourceForURL:(NSURL *)remote NS_SWIFT_NAME(keptSource(for:));

/**
 * Deixa o vídeo pronto para colar: se já serve (formato e tamanho), guarda como está;
 * senão, faz uma versão MP4 (H.264 + AAC) que cabe no limite. O original nunca é alterado.
 *   consume: o arquivo é temporário (baixado): sai do disco no fim;
 *   lowMemory: no teclado, que tem pouca memória (no máximo 720p).
 */
+ (void)prepareFile:(NSURL *)file
             remote:(NSURL *)remote
            consume:(BOOL)consume
          lowMemory:(BOOL)lowMemory
           progress:(nullable KeyconVideoProgress)progress
         completion:(KeyconVideoReady)completion
    NS_SWIFT_NAME(prepare(file:remote:consume:lowMemory:progress:completion:));

/// Para as preparações pedidas até agora.
+ (void)cancelAll;

/// Anota um passo no relatório dos testes (só números; ver "Relatório").
+ (void)report:(NSDictionary<NSString *, id> *)entry NS_SWIFT_NAME(report(_:));

@end

NS_ASSUME_NONNULL_END
