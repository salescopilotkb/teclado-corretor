// AudioDrag.m — expõe o arrastar do áudio (Swift) ao React Native.
#import <React/RCTViewManager.h>

@interface RCT_EXTERN_MODULE(KeyconAudioDragManager, RCTViewManager)

RCT_EXPORT_VIEW_PROPERTY(url, NSString)
RCT_EXPORT_VIEW_PROPERTY(name, NSString)

@end
