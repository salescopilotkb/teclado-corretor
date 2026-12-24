#import <objc/runtime.h>

#import "KeyconVideoEncoder.h"

NS_ASSUME_NONNULL_BEGIN

/// Faz de conta que o iPhone não deixa o teclado converter (casos "recusa"): o conversor responde
/// como numa interrupção, sem começar. Só existe no teclado do laboratório.
@implementation KeyconVideoEncoder (Lab)

+ (void)load {
  method_exchangeImplementations(class_getClassMethod(self, @selector(encode:to:plan:duration:run:onFrame:)),
                                 class_getClassMethod(self, @selector(lab_encode:to:plan:duration:run:onFrame:)));
}

+ (nullable NSError *)lab_encode:(NSURL *)input
                              to:(NSURL *)output
                            plan:(KeyconVideoPlan)plan
                        duration:(double)duration
                             run:(KeyconVideoRun *)run
                         onFrame:(nullable KeyconVideoFrame)onFrame {
  if ([[NSUserDefaults standardUserDefaults] boolForKey:@"lab.recusa"]) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  // Trocados: este nome agora é o do conversor de verdade
  return [self lab_encode:input to:output plan:plan duration:duration run:run onFrame:onFrame];
}

@end

NS_ASSUME_NONNULL_END
