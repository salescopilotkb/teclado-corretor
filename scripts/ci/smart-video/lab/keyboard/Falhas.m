#import <UIKit/UIKit.h>
#import <objc/runtime.h>

#import "KeyconSmartVideo.h"
#import "KeyconVideoEncoder.h"

NS_ASSUME_NONNULL_BEGIN

// O que um iPhone de verdade tem e o simulador não: pouca memória para o teclado, e a conversão que o
// sistema não deixa fazer. O pedido vem do App Group (lab-falhas.json):
//   teclado: o teclado não pode converter · iphone: o serviço do iPhone também não · livreMB: memória livre
//   tardia: o iPhone só diz que guardou a cópia meio segundo depois, como pode acontecer a partir do iOS 27
// Só entra no laboratório (project.yml) e no app compilado por ele (app.sh).

static id _Nullable LabFalha(NSString *nome) {
  static NSDictionary *pedido;
  static CFAbsoluteTime lido;
  @synchronized([KeyconVideoEncoder class]) {
    // Perguntam a cada quadro: relê o arquivo só de vez em quando
    if (CFAbsoluteTimeGetCurrent() - lido > 0.3) {
      lido = CFAbsoluteTimeGetCurrent();
      NSURL *grupo = [[NSFileManager defaultManager] containerURLForSecurityApplicationGroupIdentifier:@"group.com.keycon.app"];
      NSData *json = [NSData dataWithContentsOfURL:[grupo URLByAppendingPathComponent:@"lab-falhas.json"]];
      pedido = json ? [NSJSONSerialization JSONObjectWithData:json options:0 error:nil] : nil;
    }
    return pedido[nome];
  }
}

static void LabTroca(Class classe, SEL original, SEL nossa) {
  method_exchangeImplementations(class_getClassMethod(classe, original), class_getClassMethod(classe, nossa));
}

@implementation KeyconVideoEncoder (Lab)

+ (void)load {
  LabTroca(self, @selector(encode:to:plan:duration:lean:run:onFrame:), @selector(lab_encode:to:plan:duration:lean:run:onFrame:));
  LabTroca(self, @selector(export:to:plan:limit:run:onFrame:), @selector(lab_export:to:plan:limit:run:onFrame:));
}

// Trocados: dentro de cada um, o nome lab_ é o do conversor de verdade

+ (nullable NSError *)lab_encode:(NSURL *)input
                              to:(NSURL *)output
                            plan:(KeyconVideoPlan)plan
                        duration:(double)duration
                            lean:(BOOL)lean
                             run:(KeyconVideoRun *)run
                         onFrame:(nullable KeyconVideoFrame)onFrame {
  if ([LabFalha(@"teclado") boolValue]) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  return [self lab_encode:input to:output plan:plan duration:duration lean:lean run:run onFrame:onFrame];
}

+ (nullable NSError *)lab_export:(NSURL *)input
                              to:(NSURL *)output
                            plan:(KeyconVideoPlan)plan
                           limit:(long long)limit
                             run:(KeyconVideoRun *)run
                         onFrame:(nullable KeyconVideoFrame)onFrame {
  if ([LabFalha(@"iphone") boolValue]) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  return [self lab_export:input to:output plan:plan limit:limit run:run onFrame:onFrame];
}

@end

@interface KeyconSmartVideo (Lab)
+ (long long)freeMemory;
@end

@implementation KeyconSmartVideo (LabFalhas)

+ (void)load {
  LabTroca(self, @selector(freeMemory), @selector(lab_freeMemory));
}

+ (long long)lab_freeMemory {
  long long livre = [LabFalha(@"livreMB") longLongValue];
  return livre > 0 ? livre * 1024 * 1024 : [self lab_freeMemory];
}

@end

static NSInteger (*LabContadorDoIPhone)(id, SEL);

static NSInteger LabContador(id area, SEL nome) {
  static NSInteger dito = NSNotFound;
  static CFAbsoluteTime mudou;
  NSInteger agora = LabContadorDoIPhone(area, nome);
  if (dito != NSNotFound && agora != dito && [LabFalha(@"tardia") boolValue]) {
    if (mudou == 0) mudou = CFAbsoluteTimeGetCurrent();
    if (CFAbsoluteTimeGetCurrent() - mudou < 0.5) return dito;
  }
  mudou = 0;
  dito = agora;
  return agora;
}

__attribute__((constructor)) static void LabTrocaContador(void) {
  Method contador = class_getInstanceMethod(NSClassFromString(@"_UIConcretePasteboard") ?: [UIPasteboard class], @selector(changeCount));
  LabContadorDoIPhone = (NSInteger (*)(id, SEL))method_getImplementation(contador);
  method_setImplementation(contador, (IMP)LabContador);
}

NS_ASSUME_NONNULL_END
