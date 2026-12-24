// KeyconVideoEncoder (iOS) — analisa e converte vídeos para o KeyconSmartVideo.
// ---------------------------------------------------------------------------
// Conversão: lê, reduz e grava quadro a quadro (nunca o vídeo inteiro na memória), para
// MP4 com H.264 + AAC, o que todo app de conversa toca. A imagem sai em pé quando o vídeo
// é em pé, e o HDR vira as cores comuns.
//
// Roda também dentro do teclado, onde qualquer exceção fecharia o teclado no meio da
// conversa: aqui elas viram um erro comum.
//
// Este arquivo entra nos dois alvos (ios/project.yml: pasta Shared).
#import "KeyconVideoEncoder.h"

#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <TargetConditionals.h>
#import <fcntl.h>
#import <libkern/OSByteOrder.h>
#import <unistd.h>

static NSString *const kErrorDomain = @"KeyconVideo";
static const double kMinVideoBps = 40000;
/// Abaixo disto a imagem só se sustenta pequena e com menos quadros (vídeos de mais de uns 15 min em 24 MB)
static const double kTinyVideoBps = 160000;
static const double kMinAudioBps = 32000;

#pragma mark - Erros e arquivos

static NSError *KSVMakeError(KeyconVideoError code, NSError *_Nullable cause) {
  NSString *message = @"Não foi possível preparar o vídeo. Tente de novo.";
  if (code == KeyconVideoErrorUnreadable) message = @"O iPhone não conseguiu ler este vídeo.";
  if (code == KeyconVideoErrorNoSpace) message = @"Falta espaço no iPhone para preparar o vídeo.";
  if (code == KeyconVideoErrorInterrupted) message = @"A preparação do vídeo foi interrompida. Tente de novo.";
  if (code == KeyconVideoErrorCancelled) message = @"Envio cancelado.";
  if (code == KeyconVideoErrorTooLong) message = @"Este vídeo é longo demais para enviar pelo teclado. Escolha um mais curto.";
  NSMutableDictionary *info = [@{NSLocalizedDescriptionKey : message} mutableCopy];
  if (cause) info[NSUnderlyingErrorKey] = cause;
  return [NSError errorWithDomain:kErrorDomain code:code userInfo:info];
}

NSError *KeyconVideoForSound(NSError *error) {
  NSMutableDictionary *info = [error.userInfo mutableCopy];
  info[NSLocalizedDescriptionKey] = [error.localizedDescription stringByReplacingOccurrencesOfString:@"vídeo" withString:@"áudio"];
  return [NSError errorWithDomain:error.domain code:error.code userInfo:info];
}

NSError *KeyconVideoMakeError(KeyconVideoError code) {
  return KSVMakeError(code, nil);
}

BOOL KeyconVideoIsError(NSError *error, KeyconVideoError code) {
  return [error.domain isEqualToString:kErrorDomain] && error.code == code;
}

BOOL KeyconVideoDiskIsFull(NSError *error) {
  for (int i = 0; i < 10 && [error isKindOfClass:[NSError class]]; i++) {
    NSString *domain = error.domain;
    if (([domain isEqualToString:AVFoundationErrorDomain] && error.code == AVErrorDiskFull) ||
        ([domain isEqualToString:NSPOSIXErrorDomain] && error.code == ENOSPC) ||
        ([domain isEqualToString:NSCocoaErrorDomain] && error.code == NSFileWriteOutOfSpaceError) ||
        ([domain isEqualToString:NSURLErrorDomain] && error.code == NSURLErrorCannotWriteToFile)) {
      return YES;
    }
    error = error.userInfo[NSUnderlyingErrorKey];
  }
  return NO;
}

NSString *KeyconVideoCauseOf(NSError *error) {
  NSMutableArray<NSString *> *codes = [NSMutableArray array];
  NSError *cause = error.userInfo[NSUnderlyingErrorKey];
  for (int i = 0; i < 5 && [cause isKindOfClass:[NSError class]]; i++) {
    [codes addObject:[NSString stringWithFormat:@"%@ %ld", cause.domain, (long)cause.code]];
    cause = cause.userInfo[NSUnderlyingErrorKey];
  }
  return codes.count ? [codes componentsJoinedByString:@" < "] : nil;
}

long long KeyconVideoFileSize(NSURL *file) {
  return (long long)[[[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:nil] fileSize];
}

void KeyconVideoRemove(NSURL *file) {
  if (file) [[NSFileManager defaultManager] removeItemAtURL:file error:nil];
}

/// O motivo de o leitor ou o gravador do iPhone terem parado.
static NSError *KSVErrorFrom(NSError *_Nullable reading, NSError *_Nullable writing) {
  NSError *cause = writing ?: reading;
  NSMutableArray<NSError *> *chain = [NSMutableArray array];
  if (writing) [chain addObject:writing];
  if (reading) [chain addObject:reading];
  for (NSUInteger i = 0; i < chain.count && i < 10; i++) {
    NSError *e = chain[i];
    if (KeyconVideoDiskIsFull(e)) return KSVMakeError(KeyconVideoErrorNoSpace, cause);
#if TARGET_OS_IPHONE
    // O app saiu da frente: -11847, o codificador que não abre ou para por isso (-16980, -12985 e -12903),
    // ou o iPhone que suspendeu quem pediu (-16101, -16111 e -16121).
    // Já o -11819 (o serviço de vídeo do iPhone caiu, em geral por memória) fica como falha:
    // a próxima tentativa é numa resolução menor
    BOOL away = ([e.domain isEqualToString:AVFoundationErrorDomain] && e.code == AVErrorOperationInterrupted) ||
        ([e.domain isEqualToString:NSOSStatusErrorDomain] && [@[ @-16980, @-12985, @-12903, @-16101, @-16111, @-16121 ] containsObject:@(e.code)]);
    if (away) return KSVMakeError(KeyconVideoErrorInterrupted, cause);
#endif
    NSError *under = e.userInfo[NSUnderlyingErrorKey];
    if ([under isKindOfClass:[NSError class]]) [chain addObject:under];
  }
  NSLog(@"[KeyconVideo] falhou: leitor %@ / gravador %@", reading, writing);
  return KSVMakeError(KeyconVideoErrorFailed, cause);
}

@implementation KeyconVideoRun
- (NSError *)stopError {
  if (self.cancelled) return KeyconVideoMakeError(KeyconVideoErrorCancelled);
  return self.expired ? KeyconVideoMakeError(KeyconVideoErrorInterrupted) : nil;
}
@end

#pragma mark - Faixas

static NSString *KSVCodecOf(AVAssetTrack *track) {
  CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)track.formatDescriptions.firstObject;
  if (!format) return @"";
  FourCharCode code = CMFormatDescriptionGetMediaSubType(format);
  char c[4] = {(char)(code >> 24), (char)(code >> 16), (char)(code >> 8), (char)code};
  return [[NSString alloc] initWithBytes:c length:4 encoding:NSISOLatin1StringEncoding] ?: @"";
}

/**
 * As faixas de som que a pessoa ouve. O iPhone 16 grava duas do mesmo som (AAC e Áudio
 * Espacial "apac", uma delas desligada): juntar as duas dobraria o volume. Já a gravação de
 * tela tem duas de verdade (o app e o microfone), as duas ligadas.
 */
static NSArray<AVAssetTrack *> *KSVAudioTracks(AVAsset *asset) {
  NSArray<AVAssetTrack *> *all = [asset tracksWithMediaType:AVMediaTypeAudio];
  NSMutableArray<AVAssetTrack *> *common = [NSMutableArray array], *enabled = [NSMutableArray array];
  for (AVAssetTrack *track in all) {
    if ([KSVCodecOf(track) isEqualToString:@"apac"]) continue;
    [common addObject:track];
    if (track.isEnabled) [enabled addObject:track];
  }
  if (enabled.count) return enabled;
  // Só o Espacial está ligado: vai a versão comum do mesmo som
  return common.count ? @[ common.firstObject ] : all;
}

/** Quantas faixas de som o arquivo diz ter (moov › trak › mdia › hdlr "soun"). Lê só os cabeçalhos. */
static int KSVSoundBoxes(int file, off_t at, off_t end) {
  int found = 0;
  uint8_t head[16];
  while (end - at >= 16 && pread(file, head, sizeof(head), at) == sizeof(head)) {
    uint64_t size = OSReadBigInt32(head, 0);
    off_t start = at + 8;
    if (size == 1) {
      size = OSReadBigInt64(head, 8);
      start = at + 16;
    } else if (size == 0) {
      size = (uint64_t)(end - at);
    }
    if (size < (uint64_t)(start - at) || size > (uint64_t)(end - at)) break;
    off_t next = at + (off_t)size;
    if (!memcmp(head + 4, "moov", 4) || !memcmp(head + 4, "trak", 4) || !memcmp(head + 4, "mdia", 4)) {
      found += KSVSoundBoxes(file, start, next);
    } else if (!memcmp(head + 4, "hdlr", 4)) {
      char kind[4];
      if (pread(file, kind, sizeof(kind), start + 8) == sizeof(kind) && !memcmp(kind, "soun", 4)) found++;
    }
    at = next;
  }
  return found;
}

/**
 * Tem um som que o iPhone não lê, como MP3 dentro do MP4? O AVFoundation finge que a faixa não
 * existe, e a versão otimizada sairia muda sem ninguém saber.
 */
static BOOL KSVHasHiddenSound(NSURL *url) {
  int file = open(url.fileSystemRepresentation, O_RDONLY);
  if (file < 0) return NO;
  int found = KSVSoundBoxes(file, 0, lseek(file, 0, SEEK_END));
  close(file);
  return found > 0;
}

/// Quadros por segundo: a gravação de tela varia, e a média ficaria baixa demais nos trechos com movimento.
static double KSVFps(AVAssetTrack *track) {
  double shortest = CMTimeGetSeconds(track.minFrameDuration);
  double peak = isfinite(shortest) && shortest > 0 ? 1 / shortest : 0;
  return MAX(track.nominalFrameRate, MIN(peak, 60));
}

#pragma mark - Uma conversão

/// De quanto em quanto tempo confere como a conversão está.
static const NSTimeInterval kLook = 0.25;

/// Espera até este tempo (em segundos). O que o teclado ou o app passa suspenso não conta.
static BOOL KSVWait(dispatch_semaphore_t done, NSTimeInterval seconds) {
  for (NSTimeInterval waited = 0; waited < seconds; waited += kLook) {
    if (dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(kLook * NSEC_PER_SEC))) == 0) return YES;
  }
  return NO;
}

/// A imagem e o som param juntos.
@interface KSVJob : NSObject
@property(atomic, assign) BOOL stopped;
@property(atomic, strong, nullable) NSError *error;
/// Quantas amostras já passaram: se este número não muda, a conversão travou.
@property(atomic, assign) NSUInteger passed;
/// Fica com as faixas: se elas travarem, o leitor não pode sumir no meio de uma leitura.
@property(nonatomic, strong) AVAssetReader *reader;
@end
@implementation KSVJob
@end

/**
 * Passa as amostras do leitor para o gravador, no ritmo do gravador; `ended` avisa quando a
 * faixa acaba. Chamar o gravador depois de ele falhar lança uma exceção: aqui ela só para.
 *   range: só grava o que está neste trecho (kCMTimeRangeInvalid = tudo).
 * Devolve a fila da faixa.
 */
static dispatch_queue_t KSVPump(KSVJob *job, AVAssetWriter *writer, AVAssetWriterInput *input, AVAssetReaderOutput *output,
                                CMTimeRange range, BOOL (^_Nullable keep)(CMTime), dispatch_semaphore_t ended, const char *label,
                                void (^_Nullable onTime)(CMTime)) {
  dispatch_queue_t queue = dispatch_queue_create(label, DISPATCH_QUEUE_SERIAL);
  __block BOOL done = NO;
  [input requestMediaDataWhenReadyOnQueue:queue usingBlock:^{
    while (!done && !job.stopped && input.isReadyForMoreMediaData) {
      @autoreleasepool {
        @try {
          CMSampleBufferRef sample = [output copyNextSampleBuffer];
          if (job.stopped) {
            // Parou durante a leitura, que pode ter travado: esta amostra não vai para lugar nenhum
            if (sample) CFRelease(sample);
          } else if (sample) {
            CMTime time = CMSampleBufferGetPresentationTimeStamp(sample);
            BOOL inside = !CMTIMERANGE_IS_VALID(range) || CMTIMERANGE_IS_EMPTY(range) || CMTimeRangeContainsTime(range, time);
            BOOL ok = !inside || (keep && !keep(time)) || [input appendSampleBuffer:sample];
            CFRelease(sample);
            job.passed++;
            if (!ok) job.stopped = YES;
            else if (onTime) onTime(time);
          } else {
            done = YES;
            if (writer.status == AVAssetWriterStatusWriting) [input markAsFinished];
          }
        } @catch (NSException *e) {
          NSLog(@"[KeyconVideo] %@", e);
          job.stopped = YES;
        }
        if (done || job.stopped) dispatch_semaphore_signal(ended);
      }
    }
  }];
  return queue;
}

@implementation KeyconVideoEncoder

+ (double)minVideoBps {
  return kMinVideoBps;
}

/** Sem andar por este tempo (com o teclado ou o app acordados), a conversão travou: em geral, é o serviço de vídeo do iPhone. */
+ (NSTimeInterval)stuckAfter {
  return 30;
}

#pragma mark - Análise

+ (NSDictionary<NSString *, id> *)analyze:(NSURL *)file {
  NSMutableDictionary *info = [NSMutableDictionary dictionary];
  info[@"size"] = @(KeyconVideoFileSize(file));
  info[@"container"] = file.pathExtension.lowercaseString ?: @"";

  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:file options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
  AVAssetTrack *video = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
  NSArray<AVAssetTrack *> *sounds = KSVAudioTracks(asset);

  // Até onde vão a imagem e o som: outra faixa (uma legenda) pode ir além, e não vai na versão nova
  double duration = 0;
  for (AVAssetTrack *track in video ? [sounds arrayByAddingObject:video] : sounds) {
    double end = CMTimeGetSeconds(CMTimeRangeGetEnd(track.timeRange));
    if (isfinite(end)) duration = MAX(duration, end);
  }
  if (duration <= 0) duration = CMTimeGetSeconds(asset.duration);
  info[@"duration"] = @(isfinite(duration) && duration > 0 ? duration : 0);

  // isReadable só diz que dá para extrair os dados; isDecodable, que o iPhone toca o vídeo
  info[@"readable"] = @(video != nil && video.isDecodable && asset.isReadable && !asset.hasProtectedContent);
  if (video) {
    CGRect shown = CGRectApplyAffineTransform((CGRect){CGPointZero, video.naturalSize}, video.preferredTransform);
    info[@"width"] = @(round(fabs(shown.size.width)));
    info[@"height"] = @(round(fabs(shown.size.height)));
    info[@"fps"] = @(KSVFps(video));
    info[@"videoBitrate"] = @(video.estimatedDataRate);
    info[@"videoCodec"] = KSVCodecOf(video);
  }

  AVAssetTrack *audio = sounds.firstObject;
  info[@"hasAudio"] = @(audio != nil);
  if (audio) {
    info[@"audioBitrate"] = @(audio.estimatedDataRate);
    info[@"audioCodec"] = KSVCodecOf(audio);
  } else {
    info[@"hiddenAudio"] = @(KSVHasHiddenSound(file));
  }
  return info;
}

+ (BOOL)isReady:(NSDictionary *)info limit:(long long)limit {
  long long size = [info[@"size"] longLongValue];
  if (![info[@"readable"] boolValue] || size <= 0 || size > limit) return NO;
  if (![@[ @"mp4", @"m4v", @"mov" ] containsObject:info[@"container"]]) return NO;
  // As variantes "avc3" e "hev1" nem todo iPhone toca: essas são convertidas
  if (![@[ @"avc1", @"hvc1" ] containsObject:info[@"videoCodec"] ?: @""]) return NO;
  return ![info[@"hasAudio"] boolValue] || [@[ @"aac ", @"aach", @"aacp" ] containsObject:info[@"audioCodec"] ?: @""];
}

+ (BOOL)isIntact:(NSDictionary *)result source:(NSDictionary *)source {
  if (![result[@"readable"] boolValue] || [result[@"size"] longLongValue] <= 0) return NO;
  if ([source[@"hasAudio"] boolValue] && ![result[@"hasAudio"] boolValue]) return NO;
  double expected = [source[@"duration"] doubleValue];
  return fabs([result[@"duration"] doubleValue] - expected) <= MAX(1.0, expected * 0.03);
}

#pragma mark - Tamanho e qualidade

/// Lados pares (exigência do H.264).
static NSInteger KSVEven(double value) { return MAX(2, (NSInteger)lround(value / 2.0) * 2); }

/**
 * A maior resolução em que cada ponto da imagem ainda recebe bits bastantes (senão ela fica
 * em blocos) e o maior bitrate que cabe no tamanho para a duração. Nunca aumenta o vídeo.
 */
/// 6% de folga: índice do MP4 e a variação do codificador
static double KSVTotalBps(NSDictionary *info, long long target) {
  return target * 8.0 * 0.94 / MAX(1.0, [info[@"duration"] doubleValue]);
}

+ (BOOL)canFit:(NSDictionary *)info target:(long long)target {
  return KSVTotalBps(info, target) >= kMinVideoBps + ([info[@"hasAudio"] boolValue] ? kMinAudioBps : 0);
}

+ (KeyconVideoPlan)planFor:(NSDictionary *)info target:(long long)target ceiling:(double)ceiling maxShort:(double)maxShort {
  double total = KSVTotalBps(info, target);
  double audio = ![info[@"hasAudio"] boolValue] ? 0 : total >= 1200000 ? 128000 : total >= 600000 ? 96000 : total >= 280000 ? 64000 : kMinAudioBps;
  double video = MAX(MIN(total - audio, ceiling), kMinVideoBps);
  double sourceFps = [info[@"fps"] doubleValue];
  double fps = sourceFps >= 1 ? MIN(30.0, round(sourceFps)) : 30.0;
  BOOL tiny = video < kTinyVideoBps;
  if (tiny) fps = MIN(fps, 15.0);

  double width = MAX(2.0, [info[@"width"] doubleValue]);
  double height = MAX(2.0, [info[@"height"] doubleValue]);
  double shortSide = MIN(width, height);
  double ratio = MAX(width, height) / shortSide;
  double chosen = MIN(MIN(tiny ? 240.0 : 360.0, maxShort), shortSide);
  const double tiers[] = {1080.0, 720.0, 480.0};
  for (int i = 0; i < 3; i++) {
    double side = MIN(tiers[i], shortSide);
    if (tiers[i] <= maxShort && video >= 0.055 * side * side * ratio * fps) {
      chosen = MAX(chosen, side);
      break;
    }
  }

  // Mais que isso não melhora a imagem que o app da conversa entrega
  double cap = chosen > 720 ? 8000000 : chosen > 480 ? 5000000 : 2500000;
  video = MIN(video, cap);
  // Nem gasta muito mais que o original (o HEVC precisa de mais bits quando vira H.264)
  double source = [info[@"videoBitrate"] doubleValue];
  if (source > 0) video = MIN(video, MAX(source * 1.6, kMinVideoBps));

  double factor = chosen / shortSide;
  KeyconVideoPlan plan;
  plan.width = KSVEven(width * factor);
  plan.height = KSVEven(height * factor);
  plan.videoBps = video;
  plan.audioBps = audio;
  plan.fps = fps;
  return plan;
}

#pragma mark - Conversão

+ (nullable NSError *)encode:(NSURL *)input
                          to:(NSURL *)output
                        plan:(KeyconVideoPlan)plan
                    duration:(double)duration
                        lean:(BOOL)lean
                         run:(KeyconVideoRun *)run
                     onFrame:(nullable KeyconVideoFrame)onFrame {
  NSError *error = nil;
  @try {
    error = [self convert:input to:output plan:plan duration:duration lean:lean run:run onFrame:onFrame];
  } @catch (NSException *e) {
    // Um vídeo que o iPhone não aceita converter
    NSLog(@"[KeyconVideo] %@", e);
    error = KeyconVideoMakeError(KeyconVideoErrorFailed);
  }
  if (error) KeyconVideoRemove(output);
  return error;
}

static NSDictionary *KSVCommonColors(void) {
  return @{
    AVVideoColorPrimariesKey : AVVideoColorPrimaries_ITU_R_709_2,
    AVVideoTransferFunctionKey : AVVideoTransferFunction_ITU_R_709_2,
    AVVideoYCbCrMatrixKey : AVVideoYCbCrMatrix_ITU_R_709_2,
  };
}

/// Imagem: gira (vídeo em pé), reduz e troca o HDR pelas cores comuns.
+ (AVAssetReaderVideoCompositionOutput *)videoOutputFor:(AVAssetTrack *)track asset:(AVAsset *)asset plan:(KeyconVideoPlan)plan {
  CGRect shown = CGRectApplyAffineTransform((CGRect){CGPointZero, track.naturalSize}, track.preferredTransform);
  CGAffineTransform transform = track.preferredTransform;
  transform = CGAffineTransformConcat(transform, CGAffineTransformMakeTranslation(-shown.origin.x, -shown.origin.y));
  transform = CGAffineTransformConcat(
      transform, CGAffineTransformMakeScale(plan.width / MAX(1, shown.size.width), plan.height / MAX(1, shown.size.height)));

  AVMutableVideoCompositionLayerInstruction *layer =
      [AVMutableVideoCompositionLayerInstruction videoCompositionLayerInstructionWithAssetTrack:track];
  [layer setTransform:transform atTime:kCMTimeZero];
  AVMutableVideoCompositionInstruction *instruction = [AVMutableVideoCompositionInstruction videoCompositionInstruction];
  instruction.timeRange = CMTimeRangeMake(kCMTimeZero, asset.duration);
  instruction.layerInstructions = @[ layer ];
  AVMutableVideoComposition *composition = [AVMutableVideoComposition videoComposition];
  composition.renderSize = CGSizeMake(plan.width, plan.height);
  composition.frameDuration = CMTimeMake(1, (int32_t)plan.fps);
  composition.instructions = @[ instruction ];
  composition.colorPrimaries = AVVideoColorPrimaries_ITU_R_709_2;
  composition.colorTransferFunction = AVVideoTransferFunction_ITU_R_709_2;
  composition.colorYCbCrMatrix = AVVideoYCbCrMatrix_ITU_R_709_2;

  AVAssetReaderVideoCompositionOutput *out = [AVAssetReaderVideoCompositionOutput
      assetReaderVideoCompositionOutputWithVideoTracks:@[ track ]
                                         videoSettings:@{
                                           (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)
                                         }];
  out.videoComposition = composition;
  out.alwaysCopiesSampleData = NO;
  return out;
}

/**
 * Imagem para o teclado, que tem pouca memória: o iPhone já entrega os quadros pequenos e nas cores
 * comuns, e a rotação vai marcada no arquivo, como a câmera faz. Assim não passa por aqui nenhum
 * quadro no tamanho do original (um em 4K ocupa 12 MB; um em 480p, 0,6 MB).
 */
+ (AVAssetReaderTrackOutput *)smallVideoOutputFor:(AVAssetTrack *)track size:(CGSize)size {
  AVAssetReaderTrackOutput *out = [AVAssetReaderTrackOutput
      assetReaderTrackOutputWithTrack:track
                       outputSettings:@{
                         (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange),
                         (id)kCVPixelBufferWidthKey : @(size.width),
                         (id)kCVPixelBufferHeightKey : @(size.height),
                         AVVideoColorPropertiesKey : KSVCommonColors(),
                       }];
  out.alwaysCopiesSampleData = NO;
  return out;
}

+ (nullable NSError *)convert:(NSURL *)input
                           to:(NSURL *)output
                         plan:(KeyconVideoPlan)plan
                     duration:(double)duration
                         lean:(BOOL)lean
                          run:(KeyconVideoRun *)run
                      onFrame:(nullable KeyconVideoFrame)onFrame {
  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
  AVAssetTrack *videoTrack = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
  AVAssetReader *reader = videoTrack ? [AVAssetReader assetReaderWithAsset:asset error:nil] : nil;
  if (!reader) return KeyconVideoMakeError(KeyconVideoErrorUnreadable);

  // O tamanho gravado: num vídeo em pé filmado deitado, os lados do arquivo são os da câmera
  CGAffineTransform turn = videoTrack.preferredTransform;
  turn.tx = turn.ty = 0;
  CGSize coded = CGSizeMake(plan.width, plan.height);
  if (lean && fabs(turn.b) > fabs(turn.a)) coded = CGSizeMake(plan.height, plan.width);
  AVAssetReaderOutput *videoOut = lean ? [self smallVideoOutputFor:videoTrack size:coded] : [self videoOutputFor:videoTrack asset:asset plan:plan];
  if (![reader canAddOutput:videoOut]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
  [reader addOutput:videoOut];

  // Som: as faixas que a pessoa ouve, juntas, em até 2 canais
  NSArray<AVAssetTrack *> *audioTracks = KSVAudioTracks(asset);
  AVAssetReaderAudioMixOutput *audioOut = nil;
  NSUInteger channels = 2;
  if (audioTracks.count) {
    CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)audioTracks.firstObject.formatDescriptions.firstObject;
    const AudioStreamBasicDescription *stream = format ? CMAudioFormatDescriptionGetStreamBasicDescription(format) : NULL;
    if (audioTracks.count == 1 && stream && stream->mChannelsPerFrame == 1) channels = 1;
    // Com tão poucos bits, um canal só soa melhor (e em dois o iPhone nem aceita)
    if (plan.audioBps < 64000) channels = 1;
    audioOut = [AVAssetReaderAudioMixOutput assetReaderAudioMixOutputWithAudioTracks:audioTracks
                                                                       audioSettings:@{
                                                                         AVFormatIDKey : @(kAudioFormatLinearPCM),
                                                                         AVSampleRateKey : @44100,
                                                                         AVNumberOfChannelsKey : @(channels),
                                                                         AVLinearPCMBitDepthKey : @16,
                                                                         AVLinearPCMIsFloatKey : @NO,
                                                                         AVLinearPCMIsBigEndianKey : @NO,
                                                                         AVLinearPCMIsNonInterleaved : @NO,
                                                                       }];
    audioOut.alwaysCopiesSampleData = NO;
    // Som que não dá para ler: melhor avisar do que mandar o vídeo mudo
    if (![reader canAddOutput:audioOut]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
    [reader addOutput:audioOut];
  }

  // Gravação: MP4 com o índice no começo (toca enquanto baixa)
  KeyconVideoRemove(output);
  NSError *failure = nil;
  AVAssetWriter *writer = [AVAssetWriter assetWriterWithURL:output fileType:AVFileTypeMPEG4 error:&failure];
  if (!writer) return KSVErrorFrom(nil, failure);
  writer.shouldOptimizeForNetworkUse = YES;
  AVAssetWriterInput *videoIn = [AVAssetWriterInput
      assetWriterInputWithMediaType:AVMediaTypeVideo
                     outputSettings:@{
                       AVVideoCodecKey : AVVideoCodecTypeH264,
                       AVVideoWidthKey : @((NSInteger)coded.width),
                       AVVideoHeightKey : @((NSInteger)coded.height),
                       AVVideoColorPropertiesKey : KSVCommonColors(),
                       AVVideoCompressionPropertiesKey : @{
                         AVVideoAverageBitRateKey : @((NSInteger)plan.videoBps),
                         AVVideoProfileLevelKey : AVVideoProfileLevelH264HighAutoLevel,
                         AVVideoExpectedSourceFrameRateKey : @((NSInteger)plan.fps),
                         // Num vídeo muito longo, uma imagem inteira a cada 2 s gastaria quase tudo o que ele tem
                         AVVideoMaxKeyFrameIntervalDurationKey : plan.videoBps < kTinyVideoBps ? @10 : @2,
                       },
                     }];
  videoIn.expectsMediaDataInRealTime = NO;
  if (lean) {
    CGRect shown = CGRectApplyAffineTransform((CGRect){CGPointZero, coded}, turn);
    turn.tx = -shown.origin.x;
    turn.ty = -shown.origin.y;
    videoIn.transform = turn;
  }
  if (![writer canAddInput:videoIn]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
  [writer addInput:videoIn];
  AVAssetWriterInput *audioIn = nil;
  if (audioOut) {
    audioIn = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio
                                                 outputSettings:@{
                                                   AVFormatIDKey : @(kAudioFormatMPEG4AAC),
                                                   AVSampleRateKey : @44100,
                                                   AVNumberOfChannelsKey : @(channels),
                                                   AVEncoderBitRateKey : @((NSInteger)(channels == 1 ? MIN(plan.audioBps, 64000) : plan.audioBps)),
                                                 }];
    audioIn.expectsMediaDataInRealTime = NO;
    if (![writer canAddInput:audioIn]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
    [writer addInput:audioIn];
  }

  // O tempo a mais que o iPhone deu pode ter acabado entre uma tentativa e outra
  if (run.stopError) return run.stopError;
  if (![reader startReading]) return reader.error ? KSVErrorFrom(reader.error, nil) : KeyconVideoMakeError(KeyconVideoErrorUnreadable);
  if (![writer startWriting]) {
    [reader cancelReading];
    return KSVErrorFrom(nil, writer.error);
  }
  [writer startSessionAtSourceTime:kCMTimeZero];

  KSVJob *job = [KSVJob new];
  job.reader = reader;
  dispatch_semaphore_t ended = dispatch_semaphore_create(0);
  // O leitor simples entrega todos os quadros: de 60 por segundo, vai um sim e um não
  __block double due = -DBL_MAX;
  BOOL (^everyOther)(CMTime) = ^BOOL(CMTime time) {
    double now = CMTimeGetSeconds(time), gap = 1 / plan.fps;
    if (now + gap * 0.1 < due) return NO;
    due = (due < now - gap ? now : due) + gap;
    return YES;
  };
  // Onde a imagem começa depois ou acaba antes do som, a composição entrega quadros pretos: ficam de fora
  dispatch_queue_t videoQueue = KSVPump(job, writer, videoIn, videoOut, videoTrack.timeRange, lean ? everyOther : nil, ended, "com.keycon.video.imagem", ^(CMTime time) {
    double fraction = duration > 0 ? MIN(1.0, MAX(0.0, CMTimeGetSeconds(time) / duration)) : 0;
    NSError *stop = run.stopError ?: (onFrame ? onFrame(fraction) : nil);
    if (stop) {
      job.error = stop;
      job.stopped = YES;
    }
  });
  dispatch_queue_t audioQueue = audioIn ? KSVPump(job, writer, audioIn, audioOut, kCMTimeRangeInvalid, nil, ended, "com.keycon.video.som", nil) : nil;

  return [self finish:job writer:writer picture:videoQueue sound:audioQueue ended:ended run:run];
}

/** Espera as faixas acabarem e fecha o arquivo. nil = deu certo. */
+ (nullable NSError *)finish:(KSVJob *)job
                      writer:(AVAssetWriter *)writer
                     picture:(dispatch_queue_t)videoQueue
                       sound:(nullable dispatch_queue_t)audioQueue
                       ended:(dispatch_semaphore_t)ended
                         run:(KeyconVideoRun *)run {
  AVAssetReader *reader = job.reader;
  // Se o gravador falha, o iPhone para de pedir amostras e a faixa não avisa que acabou:
  // confere de tempo em tempo
  int pending = audioQueue ? 2 : 1, still = 0;
  NSUInteger seen = 0;
  while (pending > 0 && !job.stopped) {
    if (KSVWait(ended, kLook)) pending--;
    NSUInteger passed = job.passed;
    still = passed == seen ? still + 1 : 0;
    seen = passed;
    if (still * kLook > [self stuckAfter]) job.error = KeyconVideoMakeError(KeyconVideoErrorInterrupted);
    if (job.error || run.stopError || writer.status != AVAssetWriterStatusWriting || reader.status == AVAssetReaderStatusFailed) job.stopped = YES;
  }
  if (job.stopped) {
    // Espera as duas faixas pararem: cancelar durante uma leitura ou gravação não é permitido. Se o iPhone
    // travou numa delas, ela fica para trás
    dispatch_semaphore_t quiet = dispatch_semaphore_create(0);
    dispatch_group_t tracks = dispatch_group_create();
    dispatch_group_async(tracks, videoQueue, ^{
    });
    if (audioQueue) dispatch_group_async(tracks, audioQueue, ^{
    });
    dispatch_group_notify(tracks, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      dispatch_semaphore_signal(quiet);
    });
    BOOL halted = KSVWait(quiet, 5);
    NSError *why = job.error ?: run.stopError ?: KSVErrorFrom(reader.error, writer.error);
    if (halted) {
      [reader cancelReading];
      if (writer.status == AVAssetWriterStatusWriting) [writer cancelWriting];
    }
    return why;
  }

  dispatch_semaphore_t finished = dispatch_semaphore_create(0);
  [writer finishWritingWithCompletionHandler:^{
    dispatch_semaphore_signal(finished);
  }];
  if (!KSVWait(finished, [self stuckAfter])) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  return writer.status == AVAssetWriterStatusCompleted ? nil : KSVErrorFrom(nil, writer.error);
}

#pragma mark - Áudio com capa

/// A capa: pequena, para o balão da conversa ficar baixo como o de um áudio.
static const int kCoverWidth = 640, kCoverHeight = 360;
static const double kCoverBps = 60000;

/** Fundo da cor do KEYCON e as ondas de um áudio, sem texto nem logotipo: quem vê é o cliente da pessoa. */
static BOOL KSVDrawCover(CVPixelBufferRef buffer) {
  CVPixelBufferLockBaseAddress(buffer, 0);
  CGColorSpaceRef colors = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
  CGContextRef c = CGBitmapContextCreate(CVPixelBufferGetBaseAddress(buffer), kCoverWidth, kCoverHeight, 8, CVPixelBufferGetBytesPerRow(buffer),
                                         colors, kCGImageAlphaPremultipliedFirst | kCGBitmapByteOrder32Little);
  CGColorSpaceRelease(colors);
  if (c) {
    CGContextSetRGBFillColor(c, 0xF1 / 255.0, 0x78 / 255.0, 0x60 / 255.0, 1);
    CGContextFillRect(c, CGRectMake(0, 0, kCoverWidth, kCoverHeight));
    CGContextSetRGBFillColor(c, 1, 1, 1, 1);
    static const CGFloat tall[] = {34, 62, 104, 76, 138, 96, 170, 122, 84, 146, 196, 132, 92, 156, 112, 178, 120, 82, 140, 98, 66, 108, 58, 36};
    const int count = sizeof(tall) / sizeof(tall[0]);
    const CGFloat bar = 10, gap = 12;
    CGFloat x = (kCoverWidth - count * bar - (count - 1) * gap) / 2;
    for (int i = 0; i < count; i++, x += bar + gap) {
      CGPathRef path = CGPathCreateWithRoundedRect(CGRectMake(x, (kCoverHeight - tall[i]) / 2, bar, tall[i]), bar / 2, bar / 2, NULL);
      CGContextAddPath(c, path);
      CGPathRelease(path);
    }
    CGContextFillPath(c);
    CGContextRelease(c);
  }
  CVPixelBufferUnlockBaseAddress(buffer, 0);
  return c != NULL;
}

+ (nullable NSError *)wrapSound:(NSURL *)input
                             to:(NSURL *)output
                         source:(NSDictionary *)source
                          limit:(long long)limit
                            run:(KeyconVideoRun *)run
                        onFrame:(nullable KeyconVideoFrame)onFrame {
  NSError *error = nil;
  @try {
    error = [self cover:input to:output source:source limit:limit run:run onFrame:onFrame];
  } @catch (NSException *e) {
    NSLog(@"[KeyconVideo] %@", e);
    error = KeyconVideoMakeError(KeyconVideoErrorFailed);
  }
  if (error) KeyconVideoRemove(output);
  return error;
}

+ (nullable NSError *)cover:(NSURL *)input
                         to:(NSURL *)output
                     source:(NSDictionary *)source
                      limit:(long long)limit
                        run:(KeyconVideoRun *)run
                    onFrame:(nullable KeyconVideoFrame)onFrame {
  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
  NSArray<AVAssetTrack *> *sounds = KSVAudioTracks(asset);
  AVAssetReader *reader = sounds.count && !asset.hasProtectedContent ? [AVAssetReader assetReaderWithAsset:asset error:nil] : nil;
  if (!reader) return KeyconVideoMakeError(KeyconVideoErrorUnreadable);
  double room = KSVTotalBps(source, limit) - kCoverBps, duration = MAX(0.1, [source[@"duration"] doubleValue]);
  if (room < kMinAudioBps) return KeyconVideoMakeError(KeyconVideoErrorTooLong);

  CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)sounds.firstObject.formatDescriptions.firstObject;
  const AudioStreamBasicDescription *stream = format ? CMAudioFormatDescriptionGetStreamBasicDescription(format) : NULL;
  NSUInteger channels = room < 64000 || (stream && stream->mChannelsPerFrame == 1) ? 1 : 2;
  AVAssetReaderAudioMixOutput *audioOut = [AVAssetReaderAudioMixOutput assetReaderAudioMixOutputWithAudioTracks:sounds
                                                                                                  audioSettings:@{
                                                                                                    AVFormatIDKey : @(kAudioFormatLinearPCM),
                                                                                                    AVSampleRateKey : @44100,
                                                                                                    AVNumberOfChannelsKey : @(channels),
                                                                                                    AVLinearPCMBitDepthKey : @16,
                                                                                                    AVLinearPCMIsFloatKey : @NO,
                                                                                                    AVLinearPCMIsBigEndianKey : @NO,
                                                                                                    AVLinearPCMIsNonInterleaved : @NO,
                                                                                                  }];
  audioOut.alwaysCopiesSampleData = NO;
  if (![reader canAddOutput:audioOut]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
  [reader addOutput:audioOut];

  KeyconVideoRemove(output);
  NSError *failure = nil;
  AVAssetWriter *writer = [AVAssetWriter assetWriterWithURL:output fileType:AVFileTypeMPEG4 error:&failure];
  if (!writer) return KSVErrorFrom(nil, failure);
  writer.shouldOptimizeForNetworkUse = YES;
  // A imagem não se mexe: poucos quadros bastam, e um áudio longo não demora
  const double fps = MIN(10, MAX(2, round(3000 / duration)));
  AVAssetWriterInput *videoIn = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeVideo
                                                                   outputSettings:@{
                                                                     AVVideoCodecKey : AVVideoCodecTypeH264,
                                                                     AVVideoWidthKey : @(kCoverWidth),
                                                                     AVVideoHeightKey : @(kCoverHeight),
                                                                     AVVideoColorPropertiesKey : KSVCommonColors(),
                                                                     AVVideoCompressionPropertiesKey : @{
                                                                       AVVideoAverageBitRateKey : @((NSInteger)kCoverBps),
                                                                       AVVideoProfileLevelKey : AVVideoProfileLevelH264MainAutoLevel,
                                                                       AVVideoExpectedSourceFrameRateKey : @((NSInteger)fps),
                                                                       AVVideoMaxKeyFrameIntervalDurationKey : @10,
                                                                     },
                                                                   }];
  AVAssetWriterInput *audioIn = [AVAssetWriterInput assetWriterInputWithMediaType:AVMediaTypeAudio
                                                                   outputSettings:@{
                                                                     AVFormatIDKey : @(kAudioFormatMPEG4AAC),
                                                                     AVSampleRateKey : @44100,
                                                                     AVNumberOfChannelsKey : @(channels),
                                                                     AVEncoderBitRateKey : @((NSInteger)MIN(room, channels == 1 ? 96000 : 128000)),
                                                                   }];
  videoIn.expectsMediaDataInRealTime = audioIn.expectsMediaDataInRealTime = NO;
  NSDictionary *pixels = @{
    (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
    (id)kCVPixelBufferWidthKey : @(kCoverWidth),
    (id)kCVPixelBufferHeightKey : @(kCoverHeight),
    (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
  };
  AVAssetWriterInputPixelBufferAdaptor *pictures = [AVAssetWriterInputPixelBufferAdaptor assetWriterInputPixelBufferAdaptorWithAssetWriterInput:videoIn
                                                                                                                 sourcePixelBufferAttributes:pixels];
  if (![writer canAddInput:videoIn] || ![writer canAddInput:audioIn]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
  [writer addInput:videoIn];
  [writer addInput:audioIn];

  // Uma imagem só, a mesma em todos os quadros. Quem segura é o bloco que grava
  CVPixelBufferRef made = NULL;
  if (CVPixelBufferCreate(NULL, kCoverWidth, kCoverHeight, kCVPixelFormatType_32BGRA, (__bridge CFDictionaryRef)pixels, &made) != kCVReturnSuccess) {
    return KeyconVideoMakeError(KeyconVideoErrorMemory);
  }
  id picture = CFBridgingRelease(made);
  if (!KSVDrawCover((__bridge CVPixelBufferRef)picture)) return KeyconVideoMakeError(KeyconVideoErrorMemory);

  if (run.stopError) return run.stopError;
  if (![reader startReading]) return reader.error ? KSVErrorFrom(reader.error, nil) : KeyconVideoMakeError(KeyconVideoErrorUnreadable);
  if (![writer startWriting]) {
    [reader cancelReading];
    return KSVErrorFrom(nil, writer.error);
  }
  [writer startSessionAtSourceTime:kCMTimeZero];

  KSVJob *job = [KSVJob new];
  job.reader = reader;
  dispatch_semaphore_t ended = dispatch_semaphore_create(0);
  dispatch_queue_t videoQueue = dispatch_queue_create("com.keycon.audio.capa", DISPATCH_QUEUE_SERIAL);
  const long long frames = MAX(2, (long long)ceil(duration * fps));
  __block long long frame = 0;
  __block BOOL done = NO;
  [videoIn requestMediaDataWhenReadyOnQueue:videoQueue usingBlock:^{
    while (!done && !job.stopped && videoIn.isReadyForMoreMediaData) {
      @autoreleasepool {
        @try {
          if (frame >= frames) {
            done = YES;
            if (writer.status == AVAssetWriterStatusWriting) [videoIn markAsFinished];
          } else if ([pictures appendPixelBuffer:(__bridge CVPixelBufferRef)picture withPresentationTime:CMTimeMake(frame, (int32_t)fps)]) {
            frame++;
            job.passed++;
            NSError *stop = run.stopError ?: (onFrame ? onFrame((double)frame / frames) : nil);
            if (stop) {
              job.error = stop;
              job.stopped = YES;
            }
          } else {
            job.stopped = YES;
          }
        } @catch (NSException *e) {
          NSLog(@"[KeyconVideo] %@", e);
          job.stopped = YES;
        }
        if (done || job.stopped) dispatch_semaphore_signal(ended);
      }
    }
  }];
  dispatch_queue_t audioQueue = KSVPump(job, writer, audioIn, audioOut, kCMTimeRangeInvalid, nil, ended, "com.keycon.audio.som", nil);
  return [self finish:job writer:writer picture:videoQueue sound:audioQueue ended:ended run:run];
}

#pragma mark - Pelo serviço de vídeo do iPhone

+ (nullable NSError *)export:(NSURL *)input
                          to:(NSURL *)output
                        plan:(KeyconVideoPlan)plan
                       limit:(long long)limit
                         run:(KeyconVideoRun *)run
                     onFrame:(nullable KeyconVideoFrame)onFrame {
  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:nil];
  NSInteger side = MIN(plan.width, plan.height);
  NSString *preset = side > 720 ? AVAssetExportPreset1920x1080
      : side > 540             ? AVAssetExportPreset1280x720
      : side > 360             ? AVAssetExportPreset960x540
                               : AVAssetExportPreset640x480;
  // O iPhone baixa a qualidade da imagem até ela caber no tamanho pedido. O som não entra na conta dele, e
  // ele pode passar um pouco: desconta os dois. Se não couber, quem converte é o próprio teclado (ou o app).
  // E num curto não gasta mais do que o app da conversa vai mostrar (`planFor`)
  double seconds = CMTimeGetSeconds(asset.duration);
  if (!isfinite(seconds)) seconds = 0;
  AVAssetTrack *sound = KSVAudioTracks(asset).firstObject;
  double soundBytes = sound ? MIN(256000, MAX(128000, sound.estimatedDataRate)) / 8 * seconds : 0;
  double picture = MAX(MIN(limit * 0.94 - soundBytes, plan.videoBps / 8 * seconds), kMinVideoBps / 8 * seconds);
  return [self export:input to:output preset:preset limit:(long long)picture run:run onFrame:onFrame];
}

+ (BOOL)repack:(NSURL *)mov to:(NSURL *)output {
  return ![self export:mov to:output preset:AVAssetExportPresetPassthrough limit:0 run:nil onFrame:nil];
}

+ (nullable NSError *)export:(NSURL *)input
                          to:(NSURL *)output
                      preset:(NSString *)preset
                       limit:(long long)limit
                         run:(nullable KeyconVideoRun *)run
                     onFrame:(nullable KeyconVideoFrame)onFrame {
  NSError *error = nil;
  @try {
    AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:nil];
    AVAssetExportSession *export = [AVAssetExportSession exportSessionWithAsset:asset presetName:preset];
    if (![export.supportedFileTypes containsObject:AVFileTypeMPEG4]) return KeyconVideoMakeError(KeyconVideoErrorFailed);
    KeyconVideoRemove(output);
    export.outputURL = output;
    export.outputFileType = AVFileTypeMPEG4;
    export.shouldOptimizeForNetworkUse = YES;
    // Sem o lugar onde o vídeo foi gravado
    export.metadataItemFilter = [AVMetadataItemFilter metadataItemFilterForSharing];
    if (limit > 0) export.fileLengthLimit = limit;
    dispatch_semaphore_t finished = dispatch_semaphore_create(0);
    [export exportAsynchronouslyWithCompletionHandler:^{
      dispatch_semaphore_signal(finished);
    }];
    float seen = -1;
    int still = 0;
    while (!error && !KSVWait(finished, kLook)) {
      still = export.progress == seen ? still + 1 : 0;
      seen = export.progress;
      error = run.stopError ?: (onFrame ? onFrame(seen) : nil);
      if (!error && still * kLook > [self stuckAfter]) error = KeyconVideoMakeError(KeyconVideoErrorInterrupted);
    }
    if (error) {
      [export cancelExport];
      // Ainda pode estar gravando o arquivo que sai daqui a pouco
      KSVWait(finished, 5);
    } else if (export.status != AVAssetExportSessionStatusCompleted) {
      error = run.stopError ?: KSVErrorFrom(nil, export.error);
    }
  } @catch (NSException *e) {
    NSLog(@"[KeyconVideo] %@", e);
    error = KeyconVideoMakeError(KeyconVideoErrorFailed);
  }
  if (error) KeyconVideoRemove(output);
  return error;
}

@end
