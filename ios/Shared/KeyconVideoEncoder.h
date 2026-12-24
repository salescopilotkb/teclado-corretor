// KeyconVideoEncoder (iOS) — analisa e converte vídeos para o KeyconSmartVideo.
// Ver KeyconVideoEncoder.m.
#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

typedef NS_ENUM(NSInteger, KeyconVideoError) {
  KeyconVideoErrorFailed = 1,
  KeyconVideoErrorUnreadable,
  KeyconVideoErrorNoSpace,
  /// O app foi para o segundo plano: o iPhone não deixa converter vídeo lá
  KeyconVideoErrorInterrupted,
  KeyconVideoErrorMemory,
  KeyconVideoErrorCancelled,
  /// Nem na menor qualidade cabe no limite
  KeyconVideoErrorTooLong,
};

/// Erro com a mensagem para a pessoa (em português; o JS traduz).
FOUNDATION_EXPORT NSError *KeyconVideoMakeError(KeyconVideoError code);
/// O mesmo erro, com a mensagem falando do áudio.
FOUNDATION_EXPORT NSError *KeyconVideoForSound(NSError *error);
FOUNDATION_EXPORT BOOL KeyconVideoIsError(NSError *_Nullable error, KeyconVideoError code);
/// O iPhone ficou sem espaço no meio da gravação? Quem baixa e quem converte avisam cada um de um jeito.
FOUNDATION_EXPORT BOOL KeyconVideoDiskIsFull(NSError *_Nullable error);
/// Os códigos do iPhone por trás do erro, para o relatório dos testes (nil = não veio do iPhone).
FOUNDATION_EXPORT NSString *_Nullable KeyconVideoCauseOf(NSError *error);
FOUNDATION_EXPORT long long KeyconVideoFileSize(NSURL *file);
FOUNDATION_EXPORT void KeyconVideoRemove(NSURL *_Nullable file);

/// Uma preparação em andamento: a pessoa pode cancelar e o iPhone pode suspender.
@interface KeyconVideoRun : NSObject
@property(atomic, assign) BOOL cancelled;
@property(atomic, assign) BOOL expired;
/// Um vídeo antigo, que o app deixa pronto com calma: cede a vez a um que está sendo enviado.
@property(atomic, assign) BOOL background;
/// O motivo para parar (nil = segue).
@property(nonatomic, readonly, nullable) NSError *stopError;
@end

typedef struct {
  NSInteger width;
  NSInteger height;
  double videoBps;
  double audioBps;
  double fps;
} KeyconVideoPlan;

/// Chamado a cada quadro, com o andamento (0 a 1). Um erro para a conversão.
typedef NSError *_Nullable (^KeyconVideoFrame)(double fraction);

@interface KeyconVideoEncoder : NSObject

/// Tamanho, duração, resolução, FPS, bitrate e codecs do vídeo.
+ (NSDictionary<NSString *, id> *)analyze:(NSURL *)file;

/// Dá para colar como está? (senão, ganha uma versão otimizada)
+ (BOOL)isReady:(NSDictionary *)info limit:(long long)limit;

/// O arquivo gerado está inteiro? (abre, tem imagem, tem o som e a duração do original)
+ (BOOL)isIntact:(NSDictionary *)result source:(NSDictionary *)source;

/// Dá para caber em `target` bytes, nem que seja na menor qualidade? Só não dá num vídeo longo demais
/// (uns 40 minutos em 24 MB).
+ (BOOL)canFit:(NSDictionary *)info target:(long long)target;

/// O menor bitrate da imagem.
+ (double)minVideoBps;

/// Resolução e bitrate que cabem em `target` bytes. `ceiling`: o máximo para a imagem numa nova
/// tentativa, quando a anterior passou do tamanho (DBL_MAX = a primeira).
+ (KeyconVideoPlan)planFor:(NSDictionary *)info target:(long long)target ceiling:(double)ceiling maxShort:(double)maxShort;

/// Converte para MP4 (H.264 + AAC), quadro a quadro. `lean`: com o mínimo de memória, para o teclado
/// (a rotação vai marcada no arquivo). nil = deu certo; com erro, `output` não fica no disco.
+ (nullable NSError *)encode:(NSURL *)input
                          to:(NSURL *)output
                        plan:(KeyconVideoPlan)plan
                    duration:(double)duration
                        lean:(BOOL)lean
                         run:(KeyconVideoRun *)run
                     onFrame:(nullable KeyconVideoFrame)onFrame;

/// O mesmo, pelo serviço de vídeo do iPhone, que trabalha fora deste processo e não gasta a memória dele.
/// Do `plan` só vale a resolução, e aproximada: ele tem as dele, e baixa a qualidade para caber em `limit`.
+ (nullable NSError *)export:(NSURL *)input
                          to:(NSURL *)output
                        plan:(KeyconVideoPlan)plan
                       limit:(long long)limit
                         run:(KeyconVideoRun *)run
                     onFrame:(nullable KeyconVideoFrame)onFrame;

/// MOV que já serve: troca a embalagem para MP4 (o que mais apps colam), sem recomprimir.
+ (BOOL)repack:(NSURL *)mov to:(NSURL *)output;

/// Áudio: vira um vídeo leve, com uma capa parada, porque o WhatsApp não cola áudio e cola vídeo.
+ (nullable NSError *)wrapSound:(NSURL *)input
                             to:(NSURL *)output
                         source:(NSDictionary *)source
                          limit:(long long)limit
                            run:(KeyconVideoRun *)run
                        onFrame:(nullable KeyconVideoFrame)onFrame;

@end

NS_ASSUME_NONNULL_END
