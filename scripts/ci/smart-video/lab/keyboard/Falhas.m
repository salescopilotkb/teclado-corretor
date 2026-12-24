#import <UIKit/UIKit.h>
#import <objc/runtime.h>

#import "KeyconSmartVideo.h"
#import "KeyconVideoEncoder.h"

NS_ASSUME_NONNULL_BEGIN

// O que um iPhone de verdade tem e o simulador não: pouca memória para o teclado, e a conversão que o
// sistema não deixa fazer. O pedido vem do App Group (lab-falhas.json):
//   teclado: o teclado não pode converter · iphone: o serviço do iPhone também não · livreMB: memória livre
//   tardia: o iPhone só diz que guardou a cópia meio segundo depois, como pode acontecer a partir do iOS 27
//   fora: com o teclado fora da tela, e até um segundo e meio depois da volta, o iPhone não deixa copiar, nem ler o
//   que foi copiado, nem converter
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

/// Quando o teclado voltou para a tela pela última vez.
static CFAbsoluteTime LabVoltou;

static BOOL LabFora(void) {
  if (![LabFalha(@"fora") boolValue]) return NO;
  return !KeyconSmartVideo.isOnScreen || CFAbsoluteTimeGetCurrent() - LabVoltou < 1.5;
}

static KeyconVideoFrame LabQuadro(KeyconVideoFrame _Nullable onFrame) {
  return ^NSError *_Nullable(double fraction) {
    if (LabFora()) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
    return onFrame ? onFrame(fraction) : nil;
  };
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
  return [self lab_encode:input to:output plan:plan duration:duration lean:lean run:run onFrame:LabQuadro(onFrame)];
}

+ (nullable NSError *)lab_export:(NSURL *)input
                              to:(NSURL *)output
                            plan:(KeyconVideoPlan)plan
                           limit:(long long)limit
                             run:(KeyconVideoRun *)run
                         onFrame:(nullable KeyconVideoFrame)onFrame {
  if ([LabFalha(@"iphone") boolValue]) return KeyconVideoMakeError(KeyconVideoErrorInterrupted);
  return [self lab_export:input to:output plan:plan limit:limit run:run onFrame:LabQuadro(onFrame)];
}

@end

@interface KeyconSmartVideo (Lab)
+ (long long)freeMemory;
@end

@implementation KeyconSmartVideo (LabFalhas)

+ (void)load {
  LabTroca(self, @selector(freeMemory), @selector(lab_freeMemory));
  LabTroca(self, @selector(setIsOnScreen:), @selector(lab_setIsOnScreen:));
}

+ (void)lab_setIsOnScreen:(BOOL)naTela {
  if (naTela && !KeyconSmartVideo.isOnScreen) LabVoltou = CFAbsoluteTimeGetCurrent();
  [self lab_setIsOnScreen:naTela];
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
  if (LabFora()) return 0;
  NSInteger agora = LabContadorDoIPhone(area, nome);
  if (dito != NSNotFound && agora != dito && [LabFalha(@"tardia") boolValue]) {
    if (mudou == 0) mudou = CFAbsoluteTimeGetCurrent();
    if (CFAbsoluteTimeGetCurrent() - mudou < 0.5) return dito;
  }
  mudou = 0;
  dito = agora;
  return agora;
}

static NSInteger (*LabItensDoIPhone)(id, SEL);
static NSInteger LabItens(id area, SEL nome) { return LabFora() ? 0 : LabItensDoIPhone(area, nome); }

static void (*LabGuardaDoIPhone)(id, SEL, id, id);
static void LabGuarda(id area, SEL nome, id itens, id opcoes) {
  if (!LabFora()) LabGuardaDoIPhone(area, nome, itens, opcoes);
}

static void (*LabEntregaDoIPhone)(id, SEL, id, BOOL, id);
static void LabEntrega(id area, SEL nome, id itens, BOOL local, id validade) {
  if (!LabFora()) LabEntregaDoIPhone(area, nome, itens, local, validade);
}

static IMP LabTrocaNaArea(SEL nome, IMP nossa) {
  Method metodo = class_getInstanceMethod(NSClassFromString(@"_UIConcretePasteboard") ?: [UIPasteboard class], nome);
  return method_setImplementation(metodo, nossa);
}

__attribute__((constructor)) static void LabTrocaArea(void) {
  LabContadorDoIPhone = (NSInteger (*)(id, SEL))LabTrocaNaArea(@selector(changeCount), (IMP)LabContador);
  LabItensDoIPhone = (NSInteger (*)(id, SEL))LabTrocaNaArea(@selector(numberOfItems), (IMP)LabItens);
  LabGuardaDoIPhone = (void (*)(id, SEL, id, id))LabTrocaNaArea(@selector(setItems:options:), (IMP)LabGuarda);
  LabEntregaDoIPhone = (void (*)(id, SEL, id, BOOL, id))LabTrocaNaArea(@selector(setItemProviders:localOnly:expirationDate:), (IMP)LabEntrega);
}

NS_ASSUME_NONNULL_END
