// KeyconSmartVideo (iOS) — vídeos prontos para colar na conversa, no APP e no TECLADO.
// ---------------------------------------------------------------------------
// O teclado do iPhone só consegue pôr um vídeo na conversa pela área de
// transferência, e com vídeo grande isso falha. Aqui o vídeo é analisado (tamanho,
// duração, resolução, FPS, bitrate, codecs) e:
//   • já serve (MP4/MOV, H.264 ou HEVC, áudio AAC, dentro do limite): vai como está;
//   • não serve: ganha uma SEGUNDA versão, MP4 H.264 + AAC, com a maior resolução
//     (1080p, 720p ou 480p) e o maior bitrate que cabem no limite para a duração dele.
// O original (no aparelho e no Locker) nunca é alterado.
//
// As versões prontas ficam no App Group (Library/Caches/smart-video): o app prepara
// antes (ao enviar para o Locker e aos poucos, para os vídeos antigos) e o teclado só
// pega. O nome no cache vem do caminho do arquivo na nuvem, sem a assinatura do link
// (que muda quando o link é renovado).
//
// Tudo é lido e gravado do disco, quadro a quadro: nunca o vídeo inteiro na memória.
//
// Este arquivo entra nos dois alvos (ios/project.yml: pasta Shared).
#import "KeyconSmartVideo.h"

#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <CommonCrypto/CommonDigest.h>
#import <CoreMedia/CoreMedia.h>
#import <CoreVideo/CoreVideo.h>
#import <os/proc.h>

static NSString *const kGroup = @"group.com.keycon.app";
static NSString *const kLimitKey = @"smartVideo.limitMB";
static NSString *const kModeKey = @"smartVideo.copyMode";
static NSString *const kErrorDomain = @"KeyconSmartVideo";

static const long long kMB = 1024 * 1024;
/// Limite de partida, até os testes em iPhone: o mesmo teto (25 MB) que o teclado já usava, com folga.
static const NSInteger kDefaultLimitMB = 24;
static const NSInteger kMinLimitMB = 5;
static const NSInteger kMaxLimitMB = 2000;
/// Espaço das versões prontas no iPhone (as menos usadas saem primeiro).
static const long long kCacheBudget = 1024LL * 1024 * 1024;
/// Abaixo disso a imagem não presta: um vídeo longo demais fica maior que o limite.
static const double kMinVideoBps = 200000;
static const int kMaxAttempts = 3;

typedef struct {
  NSInteger width;
  NSInteger height;
  double videoBps;
  double audioBps;
  double fps;
} KSVPlan;

#pragma mark - Funções de apoio

static NSError *KSVError(NSString *message) {
  return [NSError errorWithDomain:kErrorDomain code:1 userInfo:@{NSLocalizedDescriptionKey : message}];
}
static NSError *KSVUnreadable(void) { return KSVError(@"O iPhone não conseguiu ler este vídeo."); }
static NSError *KSVFailed(void) { return KSVError(@"Não foi possível preparar o vídeo. Tente de novo."); }
static NSError *KSVNoSpace(void) { return KSVError(@"Falta espaço no iPhone para preparar o vídeo."); }

static NSString *KSVFourCC(FourCharCode code) {
  char c[4] = {(char)(code >> 24), (char)(code >> 16), (char)(code >> 8), (char)code};
  return [[NSString alloc] initWithBytes:c length:4 encoding:NSISOLatin1StringEncoding] ?: @"";
}

static long long KSVFileSize(NSURL *file) {
  return (long long)[[[NSFileManager defaultManager] attributesOfItemAtPath:file.path error:nil] fileSize];
}

/// Lados pares (exigência do H.264).
static NSInteger KSVEven(double value) { return MAX(2, (NSInteger)lround(value / 2.0) * 2); }

/**
 * Passa as amostras do leitor para o gravador, no ritmo do gravador. `group` termina
 * quando a faixa acaba (ou falha).
 */
static void KSVPump(AVAssetWriterInput *input, AVAssetReaderOutput *output, dispatch_group_t group, const char *label,
                    void (^_Nullable onTime)(CMTime), void (^onFail)(void)) {
  dispatch_queue_t queue = dispatch_queue_create(label, DISPATCH_QUEUE_SERIAL);
  __block BOOL done = NO;
  dispatch_group_enter(group);
  [input requestMediaDataWhenReadyOnQueue:queue usingBlock:^{
    while (!done && input.isReadyForMoreMediaData) {
      @autoreleasepool {
        CMSampleBufferRef sample = [output copyNextSampleBuffer];
        BOOL ok = NO;
        if (sample) {
          CMTime time = CMSampleBufferGetPresentationTimeStamp(sample);
          ok = [input appendSampleBuffer:sample];
          CFRelease(sample);
          if (ok && onTime) onTime(time);
          if (!ok) onFail();
        }
        if (!ok) {
          done = YES;
          [input markAsFinished];
          dispatch_group_leave(group);
        }
      }
    }
  }];
}

@implementation KeyconSmartVideo

RCT_EXPORT_MODULE(KeyconSmartVideo)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

/** Um vídeo por vez: converter é pesado para o celular. */
+ (dispatch_queue_t)workQueue
{
  static dispatch_queue_t q;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    q = dispatch_queue_create("com.keycon.smartvideo",
                              dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0));
  });
  return q;
}

#pragma mark - Ajustes (App Group: o app grava, o teclado lê)

+ (NSUserDefaults *)defaults
{
  static NSUserDefaults *defaults;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    defaults = [[NSUserDefaults alloc] initWithSuiteName:kGroup] ?: [NSUserDefaults standardUserDefaults];
  });
  return defaults;
}

+ (long long)pasteLimitBytes
{
  NSInteger mb = [[self defaults] integerForKey:kLimitKey];
  if (mb < kMinLimitMB || mb > kMaxLimitMB) mb = kDefaultLimitMB;
  return (long long)mb * kMB;
}

+ (NSString *)copyMode
{
  NSString *mode = [[self defaults] stringForKey:kModeKey];
  return [mode isEqualToString:@"data"] || [mode isEqualToString:@"file"] ? mode : @"auto";
}

#pragma mark - Cache das versões prontas

+ (NSURL *)cacheDir
{
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *group = [fm containerURLForSecurityApplicationGroupIdentifier:kGroup];
  NSURL *base = group ? [group URLByAppendingPathComponent:@"Library/Caches" isDirectory:YES]
                      : [fm URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject;
  NSURL *dir = [base URLByAppendingPathComponent:@"smart-video" isDirectory:YES];
  [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return dir;
}

/** Onde a conversão grava antes de ir para o cache (uma versão pela metade nunca aparece como pronta). */
+ (NSURL *)scratchFile
{
  static dispatch_once_t once;
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"smart-video-tmp" isDirectory:YES];
  // Restos de uma conversão interrompida (o iPhone fechou o app ou o teclado no meio)
  dispatch_once(&once, ^{
    [fm removeItemAtURL:dir error:nil];
  });
  [fm createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return [dir URLByAppendingPathComponent:[[NSUUID UUID].UUIDString stringByAppendingPathExtension:@"mp4"]];
}

+ (NSString *)keyForURL:(NSURL *)url
{
  NSString *base = [NSString stringWithFormat:@"%@%@", url.host.lowercaseString ?: @"", url.path ?: @""];
  NSData *data = [base dataUsingEncoding:NSUTF8StringEncoding];
  unsigned char hash[CC_SHA256_DIGEST_LENGTH];
  CC_SHA256(data.bytes, (CC_LONG)data.length, hash);
  NSMutableString *hex = [NSMutableString string];
  for (int i = 0; i < 20; i++) [hex appendFormat:@"%02x", hash[i]];
  return hex;
}

+ (NSURL *)recordFile:(NSString *)key
{
  return [[self cacheDir] URLByAppendingPathComponent:[key stringByAppendingPathExtension:@"json"]];
}

+ (nullable NSDictionary *)recordForKey:(NSString *)key
{
  NSData *json = [NSData dataWithContentsOfURL:[self recordFile:key]];
  id record = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
  return [record isKindOfClass:[NSDictionary class]] ? record : nil;
}

+ (nullable NSURL *)readyFileForURL:(NSURL *)remote
{
  NSDictionary *record = [self recordForKey:[self keyForURL:remote]];
  NSString *name = record[@"name"];
  if (![name isKindOfClass:[NSString class]]) return nil;
  NSURL *file = [[self cacheDir] URLByAppendingPathComponent:name.lastPathComponent];
  long long size = KSVFileSize(file);
  if (size <= 0) return nil;
  long long limit = [self pasteLimitBytes];
  // Otimizado para outro limite: refaz (limite maior = mais qualidade; menor = precisa caber)
  if ([record[@"optimized"] boolValue] ? [record[@"limit"] longLongValue] != limit : size > limit) return nil;
  // Usado agora: é dos últimos a sair do cache
  [[NSFileManager defaultManager] setAttributes:@{NSFileModificationDate : [NSDate date]} ofItemAtPath:file.path error:nil];
  return file;
}

/** Guarda a versão pronta. nil = não coube no aparelho. */
+ (nullable NSURL *)store:(NSURL *)file key:(NSString *)key info:(NSDictionary *)info move:(BOOL)move
{
  NSFileManager *fm = [NSFileManager defaultManager];
  NSURL *dir = [self cacheDir];
  NSString *ext = file.pathExtension.length ? file.pathExtension.lowercaseString : @"mp4";
  [fm removeItemAtURL:[self recordFile:key] error:nil];
  for (NSString *old in @[ @"mp4", @"mov", @"m4v" ]) {
    [fm removeItemAtURL:[dir URLByAppendingPathComponent:[key stringByAppendingPathExtension:old]] error:nil];
  }
  NSURL *target = [dir URLByAppendingPathComponent:[key stringByAppendingPathExtension:ext]];
  BOOL ok = move ? [fm moveItemAtURL:file toURL:target error:nil] : [fm copyItemAtURL:file toURL:target error:nil];
  if (!ok) return nil;
  [fm setAttributes:@{NSFileModificationDate : [NSDate date]} ofItemAtPath:target.path error:nil];
  NSDictionary *record = @{
    @"name" : target.lastPathComponent,
    @"optimized" : info[@"optimized"] ?: @NO,
    @"limit" : @([self pasteLimitBytes]),
  };
  NSData *json = [NSJSONSerialization dataWithJSONObject:record options:0 error:nil];
  if (![json writeToURL:[self recordFile:key] atomically:YES]) {
    [fm removeItemAtURL:target error:nil];
    return nil;
  }
  [self trimKeeping:target.lastPathComponent];
  return target;
}

/** Os vídeos guardados, do usado há mais tempo para o mais recente. */
+ (NSArray<NSURL *> *)cachedVideos
{
  NSArray<NSURL *> *all = [[NSFileManager defaultManager] contentsOfDirectoryAtURL:[self cacheDir]
                                                        includingPropertiesForKeys:@[ NSURLContentModificationDateKey ]
                                                                           options:0
                                                                             error:nil];
  NSArray<NSURL *> *videos = [all filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSURL *url, NSDictionary *_) {
    return ![url.pathExtension isEqualToString:@"json"];
  }]];
  return [videos sortedArrayUsingComparator:^NSComparisonResult(NSURL *a, NSURL *b) {
    NSDate *da = nil, *db = nil;
    [a getResourceValue:&da forKey:NSURLContentModificationDateKey error:nil];
    [b getResourceValue:&db forKey:NSURLContentModificationDateKey error:nil];
    return [da ?: [NSDate distantPast] compare:db ?: [NSDate distantPast]];
  }];
}

+ (void)trimKeeping:(nullable NSString *)keep
{
  NSArray<NSURL *> *videos = [self cachedVideos];
  long long total = 0;
  for (NSURL *file in videos) total += KSVFileSize(file);
  for (NSURL *file in videos) {
    if (total <= kCacheBudget) return;
    if ([file.lastPathComponent isEqualToString:keep]) continue;
    total -= KSVFileSize(file);
    [[NSFileManager defaultManager] removeItemAtURL:file error:nil];
    [[NSFileManager defaultManager] removeItemAtURL:[self recordFile:file.lastPathComponent.stringByDeletingPathExtension] error:nil];
  }
}

+ (BOOL)hasSpaceFor:(long long)bytes
{
  NSNumber *free = nil;
  NSURL *home = [NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES];
  [home getResourceValue:&free forKey:NSURLVolumeAvailableCapacityForImportantUsageKey error:nil];
  // Sem a medida (0 ou nil), tenta assim mesmo: a gravação avisa se faltar espaço
  return free.longLongValue <= 0 || free.longLongValue > bytes + 100 * kMB;
}

#pragma mark - Análise

+ (NSDictionary<NSString *, id> *)analyzeFile:(NSURL *)file
{
  NSMutableDictionary *info = [NSMutableDictionary dictionary];
  info[@"size"] = @(KSVFileSize(file));
  info[@"container"] = file.pathExtension.lowercaseString ?: @"";

  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:file options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
  double duration = CMTimeGetSeconds(asset.duration);
  info[@"duration"] = @(isfinite(duration) && duration > 0 ? duration : 0);

  AVAssetTrack *video = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
  info[@"readable"] = @(video != nil && asset.isReadable && !asset.hasProtectedContent);
  if (video) {
    CGRect shown = CGRectApplyAffineTransform((CGRect){CGPointZero, video.naturalSize}, video.preferredTransform);
    info[@"width"] = @(round(fabs(shown.size.width)));
    info[@"height"] = @(round(fabs(shown.size.height)));
    info[@"fps"] = @(video.nominalFrameRate);
    info[@"videoBitrate"] = @(video.estimatedDataRate);
    CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)video.formatDescriptions.firstObject;
    info[@"videoCodec"] = format ? KSVFourCC(CMFormatDescriptionGetMediaSubType(format)) : @"";
  }

  AVAssetTrack *audio = [asset tracksWithMediaType:AVMediaTypeAudio].firstObject;
  info[@"hasAudio"] = @(audio != nil);
  if (audio) {
    info[@"audioBitrate"] = @(audio.estimatedDataRate);
    CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)audio.formatDescriptions.firstObject;
    if (format) {
      info[@"audioCodec"] = KSVFourCC(CMFormatDescriptionGetMediaSubType(format));
      const AudioStreamBasicDescription *stream = CMAudioFormatDescriptionGetStreamBasicDescription(format);
      if (stream) info[@"channels"] = @(stream->mChannelsPerFrame);
    }
  }
  return info;
}

/** Dá para colar como está? (senão, ganha uma versão otimizada) */
+ (BOOL)isReady:(NSDictionary *)info limit:(long long)limit
{
  long long size = [info[@"size"] longLongValue];
  if (![info[@"readable"] boolValue] || size <= 0 || size > limit) return NO;
  if (![@[ @"mp4", @"m4v", @"mov" ] containsObject:info[@"container"]]) return NO;
  if (![@[ @"avc1", @"avc3", @"hvc1", @"hev1" ] containsObject:info[@"videoCodec"] ?: @""]) return NO;
  return ![info[@"hasAudio"] boolValue] || [@[ @"aac ", @"aach", @"aacp" ] containsObject:info[@"audioCodec"] ?: @""];
}

#pragma mark - Versão otimizada

/**
 * Resolução e bitrate que cabem em `target` bytes: a maior resolução em que cada ponto da
 * imagem ainda recebe bits bastantes (senão ela fica em blocos). Nunca aumenta o vídeo.
 * `scale` < 1 = nova tentativa, porque a anterior passou do tamanho.
 */
+ (KSVPlan)planFor:(NSDictionary *)info target:(long long)target scale:(double)scale maxShort:(double)maxShort
{
  double duration = MAX(1.0, [info[@"duration"] doubleValue]);
  // 6% de folga: índice do MP4 e a variação do codificador
  double total = target * 8.0 * 0.94 * scale / duration;
  double audio = ![info[@"hasAudio"] boolValue] ? 0 : total >= 1200000 ? 128000 : total >= 600000 ? 96000 : 64000;
  double video = MAX(total - audio, kMinVideoBps);
  double sourceFps = [info[@"fps"] doubleValue];
  double fps = sourceFps >= 1 ? MIN(30.0, round(sourceFps)) : 30.0;

  double width = MAX(2.0, [info[@"width"] doubleValue]);
  double height = MAX(2.0, [info[@"height"] doubleValue]);
  double shortSide = MIN(width, height);
  double ratio = MAX(width, height) / shortSide;
  double chosen = MIN(480.0, shortSide);
  const double tiers[] = {1080.0, 720.0};
  for (int i = 0; i < 2; i++) {
    double side = MIN(tiers[i], shortSide);
    if (side <= maxShort && video >= 0.055 * side * side * ratio * fps) {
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
  KSVPlan plan;
  plan.width = KSVEven(width * factor);
  plan.height = KSVEven(height * factor);
  plan.videoBps = video;
  plan.audioBps = audio;
  plan.fps = fps;
  return plan;
}

/** Converte (lê, reduz e grava, quadro a quadro). nil = deu certo. */
+ (nullable NSError *)encode:(NSURL *)input
                          to:(NSURL *)output
                        plan:(KSVPlan)plan
                    duration:(double)duration
                    progress:(nullable KeyconVideoProgress)progress
{
  AVURLAsset *asset = [AVURLAsset URLAssetWithURL:input options:@{AVURLAssetPreferPreciseDurationAndTimingKey : @YES}];
  AVAssetTrack *videoTrack = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
  if (!videoTrack) return KSVUnreadable();
  AVAssetReader *reader = [AVAssetReader assetReaderWithAsset:asset error:nil];
  if (!reader) return KSVUnreadable();

  // ── Imagem: gira (vídeo em pé), reduz e troca o HDR pelas cores comuns ──
  CGRect shown = CGRectApplyAffineTransform((CGRect){CGPointZero, videoTrack.naturalSize}, videoTrack.preferredTransform);
  CGAffineTransform transform = videoTrack.preferredTransform;
  transform = CGAffineTransformConcat(transform, CGAffineTransformMakeTranslation(-shown.origin.x, -shown.origin.y));
  transform = CGAffineTransformConcat(
      transform, CGAffineTransformMakeScale(plan.width / MAX(1, shown.size.width), plan.height / MAX(1, shown.size.height)));

  AVMutableVideoCompositionLayerInstruction *layer =
      [AVMutableVideoCompositionLayerInstruction videoCompositionLayerInstructionWithAssetTrack:videoTrack];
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

  AVAssetReaderVideoCompositionOutput *videoOut = [AVAssetReaderVideoCompositionOutput
      assetReaderVideoCompositionOutputWithVideoTracks:@[ videoTrack ]
                                         videoSettings:@{
                                           (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange)
                                         }];
  videoOut.videoComposition = composition;
  videoOut.alwaysCopiesSampleData = NO;
  if (![reader canAddOutput:videoOut]) return KSVFailed();
  [reader addOutput:videoOut];

  // ── Som: todas as faixas juntas, em até 2 canais ──
  NSArray<AVAssetTrack *> *audioTracks = [asset tracksWithMediaType:AVMediaTypeAudio];
  AVAssetReaderAudioMixOutput *audioOut = nil;
  NSUInteger channels = 2;
  if (audioTracks.count) {
    CMFormatDescriptionRef format = (__bridge CMFormatDescriptionRef)audioTracks.firstObject.formatDescriptions.firstObject;
    const AudioStreamBasicDescription *stream = format ? CMAudioFormatDescriptionGetStreamBasicDescription(format) : NULL;
    if (audioTracks.count == 1 && stream && stream->mChannelsPerFrame == 1) channels = 1;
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
    // Vídeo com som que não dá para ler: melhor avisar do que mandar mudo
    if (![reader canAddOutput:audioOut]) return KSVFailed();
    [reader addOutput:audioOut];
  }

  // ── Gravação: MP4 com o índice no começo (toca enquanto baixa) ──
  [[NSFileManager defaultManager] removeItemAtURL:output error:nil];
  AVAssetWriter *writer = [AVAssetWriter assetWriterWithURL:output fileType:AVFileTypeMPEG4 error:nil];
  if (!writer) return KSVFailed();
  writer.shouldOptimizeForNetworkUse = YES;
  AVAssetWriterInput *videoIn = [AVAssetWriterInput
      assetWriterInputWithMediaType:AVMediaTypeVideo
                     outputSettings:@{
                       AVVideoCodecKey : AVVideoCodecTypeH264,
                       AVVideoWidthKey : @(plan.width),
                       AVVideoHeightKey : @(plan.height),
                       AVVideoColorPropertiesKey : @{
                         AVVideoColorPrimariesKey : AVVideoColorPrimaries_ITU_R_709_2,
                         AVVideoTransferFunctionKey : AVVideoTransferFunction_ITU_R_709_2,
                         AVVideoYCbCrMatrixKey : AVVideoYCbCrMatrix_ITU_R_709_2,
                       },
                       AVVideoCompressionPropertiesKey : @{
                         AVVideoAverageBitRateKey : @((NSInteger)plan.videoBps),
                         AVVideoProfileLevelKey : AVVideoProfileLevelH264HighAutoLevel,
                         AVVideoExpectedSourceFrameRateKey : @((NSInteger)plan.fps),
                         AVVideoMaxKeyFrameIntervalDurationKey : @2,
                       },
                     }];
  videoIn.expectsMediaDataInRealTime = NO;
  if (![writer canAddInput:videoIn]) return KSVFailed();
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
    if (![writer canAddInput:audioIn]) return KSVFailed();
    [writer addInput:audioIn];
  }

  if (![reader startReading]) return KSVUnreadable();
  if (![writer startWriting]) {
    [reader cancelReading];
    return KSVFailed();
  }
  [writer startSessionAtSourceTime:kCMTimeZero];

  dispatch_group_t group = dispatch_group_create();
  __block BOOL failed = NO;
  void (^onFail)(void) = ^{
    failed = YES;
  };
  __block double reported = -1;
  KSVPump(videoIn, videoOut, group, "com.keycon.smartvideo.video", ^(CMTime time) {
    double fraction = duration > 0 ? MIN(1.0, MAX(0.0, CMTimeGetSeconds(time) / duration)) : 0;
    if (progress && fraction - reported >= 0.02) {
      reported = fraction;
      progress(fraction);
    }
  }, onFail);
  if (audioIn) KSVPump(audioIn, audioOut, group, "com.keycon.smartvideo.audio", nil, onFail);

  // Se o gravador falha, o iPhone para de pedir amostras e o grupo não termina: confere de tempo em tempo
  while (dispatch_group_wait(group, dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.5 * NSEC_PER_SEC))) != 0) {
    if (failed || writer.status == AVAssetWriterStatusFailed || reader.status == AVAssetReaderStatusFailed) break;
  }
  if (failed || writer.status == AVAssetWriterStatusFailed || reader.status == AVAssetReaderStatusFailed) {
    NSLog(@"[KeyconSmartVideo] falhou: leitor %@ / gravador %@", reader.error, writer.error);
    BOOL full = writer.error.code == AVErrorDiskFull;
    [reader cancelReading];
    [writer cancelWriting];
    [[NSFileManager defaultManager] removeItemAtURL:output error:nil];
    return full ? KSVNoSpace() : KSVFailed();
  }

  dispatch_semaphore_t finished = dispatch_semaphore_create(0);
  [writer finishWritingWithCompletionHandler:^{
    dispatch_semaphore_signal(finished);
  }];
  dispatch_semaphore_wait(finished, DISPATCH_TIME_FOREVER);
  if (writer.status != AVAssetWriterStatusCompleted) {
    [[NSFileManager defaultManager] removeItemAtURL:output error:nil];
    return KSVFailed();
  }
  return nil;
}

/** O arquivo gerado está inteiro? (abre, tem imagem, tem o som e a duração do original) */
+ (BOOL)isIntact:(NSDictionary *)result source:(NSDictionary *)source
{
  if (![result[@"readable"] boolValue] || [result[@"size"] longLongValue] <= 0) return NO;
  if ([source[@"hasAudio"] boolValue] && ![result[@"hasAudio"] boolValue]) return NO;
  double expected = [source[@"duration"] doubleValue];
  return fabs([result[@"duration"] doubleValue] - expected) <= MAX(1.0, expected * 0.03);
}

/** Gera a versão otimizada em `output`, conferindo o tamanho REAL e refazendo se passou. */
+ (nullable NSDictionary *)optimize:(NSURL *)input
                                 to:(NSURL *)output
                             source:(NSDictionary *)source
                          lowMemory:(BOOL)lowMemory
                           progress:(nullable KeyconVideoProgress)progress
                              error:(NSError **)error
{
  long long limit = [self pasteLimitBytes];
  if (![self hasSpaceFor:limit]) {
    *error = KSVNoSpace();
    return nil;
  }
  double maxShort = 1080;
  if (lowMemory) {
    // Quanto ainda cabe antes de o iPhone fechar o teclado (0 no simulador)
    long long available = (long long)os_proc_available_memory();
    maxShort = available > 0 && available < 25 * kMB ? 480 : 720;
  }
  double scale = 1;
  NSDictionary *best = nil;
  for (int attempt = 1; attempt <= kMaxAttempts; attempt++) {
    KSVPlan plan = [self planFor:source target:limit scale:scale maxShort:maxShort];
    NSError *failure = [self encode:input to:output plan:plan duration:[source[@"duration"] doubleValue] progress:progress];
    if (failure) {
      // Pouca memória para esta resolução: tenta uma menor antes de desistir
      if (maxShort > 480 && attempt < kMaxAttempts && failure.code == 1 && MIN(plan.width, plan.height) > 480) {
        maxShort = MIN(plan.width, plan.height) > 720 ? 720 : 480;
        continue;
      }
      *error = failure;
      return nil;
    }
    NSDictionary *result = [self analyzeFile:output];
    if (![self isIntact:result source:source]) {
      [[NSFileManager defaultManager] removeItemAtURL:output error:nil];
      *error = KSVFailed();
      return nil;
    }
    best = result;
    long long size = [result[@"size"] longLongValue];
    // Coube, ou já está na menor qualidade aceitável (vídeo muito longo)
    if (size <= limit || plan.videoBps <= kMinVideoBps) break;
    scale *= 0.95 * (double)limit / (double)size;
  }
  NSMutableDictionary *info = [best mutableCopy];
  info[@"optimized"] = @YES;
  info[@"overLimit"] = @([best[@"size"] longLongValue] > limit);
  info[@"sourceSize"] = source[@"size"];
  return info;
}

+ (void)prepareFile:(NSURL *)file
             remote:(nullable NSURL *)remote
            consume:(BOOL)consume
          lowMemory:(BOOL)lowMemory
           progress:(nullable KeyconVideoProgress)progress
         completion:(KeyconVideoReady)completion
{
  dispatch_async([self workQueue], ^{
    @autoreleasepool {
      NSFileManager *fm = [NSFileManager defaultManager];
      // Outro pedido pode ter preparado o mesmo vídeo enquanto este esperava a vez
      NSURL *cached = remote ? [self readyFileForURL:remote] : nil;
      if (cached) {
        if (consume) [fm removeItemAtURL:file error:nil];
        completion(cached, [self analyzeFile:cached], nil);
        return;
      }
      NSString *key = remote ? [self keyForURL:remote] : [NSUUID UUID].UUIDString.lowercaseString;
      NSDictionary *source = [self analyzeFile:file];

      // Já serve: vai como está, sem perder qualidade
      if ([self isReady:source limit:[self pasteLimitBytes]]) {
        NSURL *ready = [self store:file key:key info:source move:consume];
        completion(ready ?: file, source, nil);
        return;
      }

      NSError *error = nil;
      NSDictionary *info = nil;
      NSURL *output = [self scratchFile];
      if ([source[@"readable"] boolValue]) {
        info = [self optimize:file to:output source:source lowMemory:lowMemory progress:progress error:&error];
      } else {
        error = KSVUnreadable();
      }
      if (consume) [fm removeItemAtURL:file error:nil];
      if (!info) {
        completion(nil, nil, error ?: KSVFailed());
        return;
      }
      NSURL *ready = [self store:output key:key info:info move:YES];
      if (!ready) {
        [fm removeItemAtURL:output error:nil];
        completion(nil, nil, KSVNoSpace());
        return;
      }
      completion(ready, info, nil);
    }
  });
}

#pragma mark - API JS (src/native/SmartVideo.ts)

+ (nullable NSURL *)fileURLFor:(NSString *)uri
{
  if ([uri hasPrefix:@"/"]) return [NSURL fileURLWithPath:uri];
  NSURL *url = [NSURL URLWithString:uri];
  return url.isFileURL ? url : nil;
}

/** O que o app mostra de um vídeo pronto. */
+ (NSDictionary *)summary:(nullable NSDictionary *)info
{
  return @{
    @"size" : info[@"size"] ?: @0,
    @"optimized" : info[@"optimized"] ?: @NO,
    @"overLimit" : info[@"overLimit"] ?: @NO,
  };
}

RCT_EXPORT_METHOD(getConfig:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@{
    @"limitMB" : @([KeyconSmartVideo pasteLimitBytes] / kMB),
    @"defaultLimitMB" : @(kDefaultLimitMB),
    @"copyMode" : [KeyconSmartVideo copyMode],
  });
}

RCT_EXPORT_METHOD(setConfig:(double)limitMB
                  copyMode:(NSString *)copyMode
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [KeyconSmartVideo defaults];
  // O padrão não fica gravado: se uma versão nova mudar o padrão, vale o novo
  if ((NSInteger)limitMB == kDefaultLimitMB) [defaults removeObjectForKey:kLimitKey];
  else [defaults setInteger:(NSInteger)limitMB forKey:kLimitKey];
  [defaults setObject:copyMode forKey:kModeKey];
  resolve(@YES);
}

/** App: o vídeo acabou de ir para o Locker e ainda está no iPhone. Prepara sem baixar de novo. */
RCT_EXPORT_METHOD(prepareLocal:(NSString *)uri
                  remoteUrl:(NSString *)remoteUrl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *file = [KeyconSmartVideo fileURLFor:uri];
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  if (!file || !remote) {
    resolve([NSNull null]);
    return;
  }
  [KeyconSmartVideo prepareFile:file
                         remote:remote
                        consume:NO
                      lowMemory:NO
                       progress:nil
                     completion:^(NSURL *ready, NSDictionary *info, NSError *error) {
                       if (!ready) reject(@"E_VIDEO", error.localizedDescription, error);
                       else resolve([KeyconSmartVideo summary:info]);
                     }];
}

/** Já tem a versão pronta deste vídeo? */
RCT_EXPORT_METHOD(isPrepared:(NSString *)remoteUrl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  resolve(@(remote != nil && [KeyconSmartVideo readyFileForURL:remote] != nil));
}

/**
 * App: baixa um vídeo que já estava no Locker e prepara, para o teclado achar pronto.
 * Só no Wi-Fi (não gasta o plano de dados). null = não deu agora; tenta outra hora.
 */
RCT_EXPORT_METHOD(prepareRemote:(NSString *)remoteUrl
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *remote = [NSURL URLWithString:remoteUrl];
  if (!remote) {
    resolve([NSNull null]);
    return;
  }
  static NSURLSession *session;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    NSURLSessionConfiguration *config = [NSURLSessionConfiguration ephemeralSessionConfiguration];
    config.allowsCellularAccess = NO;
    config.allowsExpensiveNetworkAccess = NO;
    config.allowsConstrainedNetworkAccess = NO;
    config.URLCache = nil;
    session = [NSURLSession sessionWithConfiguration:config];
  });
  [[session downloadTaskWithURL:remote
              completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
                NSInteger status = [response isKindOfClass:[NSHTTPURLResponse class]] ? ((NSHTTPURLResponse *)response).statusCode : 200;
                if (!location || error || status < 200 || status > 299) {
                  resolve([NSNull null]);
                  return;
                }
                // O AVFoundation reconhece o vídeo pela extensão; "qt  " no começo = MOV
                NSFileHandle *handle = [NSFileHandle fileHandleForReadingFromURL:location error:nil];
                NSData *head = [handle readDataOfLength:12];
                [handle closeFile];
                BOOL mp4 = head.length == 12 && memcmp((const char *)head.bytes + 4, "ftyp", 4) == 0 &&
                    memcmp((const char *)head.bytes + 8, "qt  ", 4) != 0;
                NSURL *kept = [[[KeyconSmartVideo scratchFile] URLByDeletingPathExtension] URLByAppendingPathExtension:mp4 ? @"mp4" : @"mov"];
                if (![[NSFileManager defaultManager] moveItemAtURL:location toURL:kept error:nil]) {
                  resolve([NSNull null]);
                  return;
                }
                [KeyconSmartVideo prepareFile:kept
                                       remote:remote
                                      consume:YES
                                    lowMemory:NO
                                     progress:nil
                                   completion:^(NSURL *ready, NSDictionary *info, NSError *failure) {
                                     if (!ready) reject(@"E_VIDEO", failure.localizedDescription, failure);
                                     else resolve([KeyconSmartVideo summary:info]);
                                   }];
              }] resume];
}

RCT_EXPORT_METHOD(cacheInfo:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSArray<NSURL *> *videos = [KeyconSmartVideo cachedVideos];
  long long total = 0;
  for (NSURL *file in videos) total += KSVFileSize(file);
  resolve(@{@"files" : @(videos.count), @"bytes" : @(total)});
}

RCT_EXPORT_METHOD(clearCache:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async([KeyconSmartVideo workQueue], ^{
    [[NSFileManager defaultManager] removeItemAtURL:[KeyconSmartVideo cacheDir] error:nil];
    resolve(@YES);
  });
}

@end
