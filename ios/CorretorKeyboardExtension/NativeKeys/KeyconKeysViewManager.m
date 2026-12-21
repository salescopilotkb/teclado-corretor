// KeyconKeysViewManager.m — expõe as teclas nativas (Swift) ao React Native.
#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(KeyconKeysViewManager, RCTViewManager)

RCT_EXPORT_VIEW_PROPERTY(config, NSDictionary)

@end
