// KeyconScreen — a tela não apaga enquanto o app envia um arquivo ou prepara um vídeo:
// com ela apagada, o iPhone para o app no meio. Só existe no app (não no teclado).
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>

@interface KeyconScreen : NSObject <RCTBridgeModule>
@end

@implementation KeyconScreen

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (dispatch_queue_t)methodQueue
{
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(keepAwake:(BOOL)on)
{
  UIApplication.sharedApplication.idleTimerDisabled = on;
}

@end
