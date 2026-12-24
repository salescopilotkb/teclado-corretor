#import <Foundation/Foundation.h>

NS_ASSUME_NONNULL_BEGIN

/// O áudio no formato das mensagens de voz (OGG com Opus, um canal): ver KeyconVoiceNote.m.
@interface KeyconVoiceNote : NSObject

/// Converte `source` (M4A, MP3, WAV...) e guarda ao lado, com o mesmo nome e a extensão .ogg.
/// Devolve nil se não deu: o áudio original continua valendo. Demora: não chamar na fila principal.
+ (nullable NSURL *)voiceNoteFrom:(NSURL *)source;

@end

NS_ASSUME_NONNULL_END
