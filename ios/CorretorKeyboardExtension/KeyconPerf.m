// Saúde do teclado: memória usada, o limite que o iPhone dá ao teclado e o tempo de
// resposta de uma tecla. Só números; lido por src/keyboard/utils/keyboardPerf.ts.
#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <mach/mach.h>
#import <os/proc.h>

@interface KeyconPerf : NSObject <RCTBridgeModule>
@end

@implementation KeyconPerf

RCT_EXPORT_MODULE()

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

// A mesma fila do KeyboardBridge: o `sinceTouch` roda logo depois de a letra entrar no campo
- (dispatch_queue_t)methodQueue {
  return dispatch_get_main_queue();
}

RCT_EXPORT_METHOD(getMemory : (RCTPromiseResolveBlock)resolve rejecter : (RCTPromiseRejectBlock)reject) {
  task_vm_info_data_t info;
  mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  if (task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&info, &count) != KERN_SUCCESS) {
    reject(@"E_MEMORY", @"Sem a medida de memória.", nil);
    return;
  }
  const double mb = 1024.0 * 1024.0;
  double used = info.phys_footprint / mb;
  double peak = MAX(used, info.ledger_phys_footprint_peak / mb);
  // Quanto ainda cabe antes de o iPhone fechar o teclado (0 no simulador)
  double available = os_proc_available_memory() / mb;
  resolve(@{
    @"usedMb" : @(round(used)),
    @"peakMb" : @(round(peak)),
    @"limitMb" : @(available > 0 ? round(used + available) : 0),
  });
}

RCT_EXPORT_METHOD(sinceTouch : (double)timestamp
                  resolver : (RCTPromiseResolveBlock)resolve
                  rejecter : (RCTPromiseRejectBlock)reject) {
  // O relógio do UITouch.timestamp é o systemUptime (em segundos)
  resolve(@([NSProcessInfo processInfo].systemUptime * 1000.0 - timestamp));
}

@end
