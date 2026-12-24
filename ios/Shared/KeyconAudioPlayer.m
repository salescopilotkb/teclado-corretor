// KeyconAudioPlayer (iOS) — toca os áudios dos atalhos (ouvir antes e depois de
// salvar), no app e no teclado. Mesma API JS do AudioPlayerModule.kt:
// play(uri) termina quando o áudio acaba (YES) ou é parado/trocado (NO); stop(),
// pause(), resume(), seek(ms) e status() (barra de tempo).
// Aceita o arquivo recém-gravado (file:// ou caminho) e o link da nuvem (https).
#import <AVFoundation/AVFoundation.h>
#import <React/RCTBridgeModule.h>

@interface KeyconAudioPlayer : NSObject <RCTBridgeModule>
@property (nonatomic, strong) AVPlayer *player;
@property (nonatomic, copy) RCTPromiseResolveBlock pendingResolve;
@property (nonatomic, copy) RCTPromiseRejectBlock pendingReject;
@property (nonatomic, strong) id endObserver;
@property (nonatomic, strong) id failObserver;
@end

@implementation KeyconAudioPlayer

RCT_EXPORT_MODULE(KeyconAudioPlayer)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

- (void)cleanup
{
  if (self.endObserver) {
    [[NSNotificationCenter defaultCenter] removeObserver:self.endObserver];
    self.endObserver = nil;
  }
  if (self.failObserver) {
    [[NSNotificationCenter defaultCenter] removeObserver:self.failObserver];
    self.failObserver = nil;
  }
  [self.player pause];
  self.player = nil;
}

/// Acabou (YES) ou foi parado (NO): avisa o JS e solta o tocador.
- (void)finish:(BOOL)ended
{
  RCTPromiseResolveBlock resolve = self.pendingResolve;
  self.pendingResolve = nil;
  self.pendingReject = nil;
  [self cleanup];
  if (resolve) resolve(@(ended));
}

RCT_EXPORT_METHOD(play:(NSString *)uri resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self finish:NO];
  NSURL *url = [uri hasPrefix:@"/"] ? [NSURL fileURLWithPath:uri] : [NSURL URLWithString:uri];
  if (!url) {
    reject(@"E_PLAY", @"Não foi possível tocar o áudio.", nil);
    return;
  }
  // Toca mesmo com a chave do silencioso ligada (a pessoa pediu para ouvir)
  [[AVAudioSession sharedInstance] setCategory:AVAudioSessionCategoryPlayback error:nil];
  [[AVAudioSession sharedInstance] setActive:YES error:nil];

  AVPlayerItem *item = [AVPlayerItem playerItemWithURL:url];
  self.player = [AVPlayer playerWithPlayerItem:item];
  self.pendingResolve = resolve;
  self.pendingReject = reject;

  __weak typeof(self) weakSelf = self;
  self.endObserver = [[NSNotificationCenter defaultCenter] addObserverForName:AVPlayerItemDidPlayToEndTimeNotification
                                                                       object:item
                                                                        queue:[NSOperationQueue mainQueue]
                                                                   usingBlock:^(NSNotification *note) {
                                                                     [weakSelf finish:YES];
                                                                   }];
  self.failObserver = [[NSNotificationCenter defaultCenter] addObserverForName:AVPlayerItemFailedToPlayToEndTimeNotification
                                                                        object:item
                                                                         queue:[NSOperationQueue mainQueue]
                                                                    usingBlock:^(NSNotification *note) {
                                                                      typeof(self) strongSelf = weakSelf;
                                                                      if (!strongSelf) return;
                                                                      RCTPromiseRejectBlock failed = strongSelf.pendingReject;
                                                                      strongSelf.pendingResolve = nil;
                                                                      strongSelf.pendingReject = nil;
                                                                      [strongSelf cleanup];
                                                                      if (failed) failed(@"E_PLAY", @"Não foi possível tocar o áudio.", nil);
                                                                    }];
  [self.player play];
}

RCT_EXPORT_METHOD(stop:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self finish:NO];
  resolve(@YES);
}

RCT_EXPORT_METHOD(pause:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self.player pause];
  resolve(@YES);
}

RCT_EXPORT_METHOD(resume:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  [self.player play];
  resolve(@YES);
}

RCT_EXPORT_METHOD(seek:(nonnull NSNumber *)ms resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  if (!self.player) {
    resolve(@NO);
    return;
  }
  CMTime to = CMTimeMakeWithSeconds(MAX(0, ms.doubleValue) / 1000.0, 600);
  [self.player seekToTime:to
          toleranceBefore:kCMTimeZero
           toleranceAfter:kCMTimeZero
        completionHandler:^(BOOL finished) {
          resolve(@(finished));
        }];
}

RCT_EXPORT_METHOD(status:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  AVPlayerItem *item = self.player.currentItem;
  if (!item) {
    resolve([NSNull null]);
    return;
  }
  double position = CMTimeGetSeconds(self.player.currentTime);
  double duration = CMTIME_IS_NUMERIC(item.duration) ? CMTimeGetSeconds(item.duration) : 0;
  resolve(@{ @"position" : @(isfinite(position) ? round(position * 1000) : 0), @"duration" : @(round(duration * 1000)) });
}

- (void)invalidate
{
  [self finish:NO];
}

@end
