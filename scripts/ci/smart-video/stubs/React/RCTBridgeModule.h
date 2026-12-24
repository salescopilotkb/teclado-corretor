// Só para o teste (scripts/ci/smart-video/run.sh): o mínimo do React Native que o módulo usa.
#import <Foundation/Foundation.h>
typedef void (^RCTPromiseResolveBlock)(id _Nullable result);
typedef void (^RCTPromiseRejectBlock)(NSString *_Nullable code, NSString *_Nullable message, NSError *_Nullable error);
@protocol RCTBridgeModule <NSObject>
@end
#define RCT_EXPORT_MODULE(name) + (NSString *)moduleName { return @ #name; }
#define RCT_EXPORT_METHOD(method) - (void)method
