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

/// O vídeo já baixado, de uma preparação que não terminou, daqui ou do app (nil = precisa baixar).
+ (nullable NSURL *)keptSourceForURL:(NSURL *)remote NS_SWIFT_NAME(keptSource(for:));

/// Falta espaço no iPhone: os vídeos que esperam outra tentativa, baixados ou pela metade, saem do disco.
+ (void)dropKeptSources;

/// O teclado já tentou este vídeo e não teve memória nem na menor qualidade: só o app prepara
/// (nil = pode tentar). Vale por 24 horas.
+ (nullable NSError *)blockedErrorForURL:(NSURL *)remote NS_SWIFT_NAME(blockedError(for:));

/// O iPhone não deixa o teclado converter este vídeo: fica para o app, como se faltasse memória.
+ (NSError *)leaveToAppForURL:(NSURL *)remote NS_SWIFT_NAME(leaveToApp(for:));

/// Alguma conversão já andou neste processo.
@property (class, readonly) BOOL encoderWorks;

/// Download interrompido: guarda o que dá para continuar e devolve (uma vez só) na próxima tentativa.
+ (void)keepPart:(nullable NSData *)part forURL:(NSURL *)remote NS_SWIFT_NAME(keepPart(_:for:));
+ (nullable NSData *)takePartForURL:(NSURL *)remote NS_SWIFT_NAME(takePart(for:));

/// O download parou por falta de internet (ou por nós): o que já baixou ainda serve para continuar.
+ (BOOL)connectionFell:(nullable NSError *)error NS_SWIFT_NAME(connectionFell(_:));

/// Para um download de vez (cancelado, ou sem espaço): o pedaço já baixado sai do disco.
+ (void)discard:(NSURLSessionDownloadTask *)download;
/// O mesmo para um download que já parou e ninguém vai continuar.
+ (void)dropPart:(nullable NSData *)part;
/// O mesmo para tudo o que já baixou deste arquivo e esperava outra tentativa.
+ (void)dropDownloadForURL:(NSURL *)remote NS_SWIFT_NAME(dropDownload(for:));
/// O mesmo para o que sobrou de um processo que o iPhone fechou no meio. Só antes do primeiro
/// download: um pedaço que vai ser retomado também está parado há muito tempo.
+ (void)dropLooseParts;
/// O mesmo quando o disco enche no meio: o iPhone deixa o pedaço lá, sem dizer qual é. Sai todo
/// pedaço que ninguém espera; só com os downloads do envio já parados.
+ (void)dropStrandedParts;
/// "Enviar pelo KEYCON": +1 antes de cada download, -1 quando ele acaba. Enquanto houver um, a limpeza espera.
+ (void)countShareDownload:(NSInteger)change;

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

/// A pessoa desistiu: para as preparações pedidas até agora.
+ (void)cancelAll;

/// Para as preparações pedidas até agora, mas os vídeos baixados ficam para a próxima tentativa.
+ (void)interruptAll;

/// O iPhone fechou o teclado no meio de uma preparação, há pouco? (responde uma vez só)
///   "again" = é só tocar no vídeo de novo, ele já está baixado; "memory" = só o app prepara; nil = não.
+ (nullable NSString *)takeUnfinished;

/// Anota um passo no relatório dos testes (só números; ver "Relatório").
+ (void)report:(NSDictionary<NSString *, id> *)entry NS_SWIFT_NAME(report(_:));

@end

NS_ASSUME_NONNULL_END
