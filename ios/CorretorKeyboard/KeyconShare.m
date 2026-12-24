// KeyconShare — envia arquivos do app (áudio dos atalhos, foto do produto com o texto).
//
// O teclado do iPhone não pode colocar áudio nem foto na conversa. Se o Colar não aparecer, a
// pessoa pede para enviar pelo app (keycon://share), que baixa os arquivos (`fetch`) e abre o
// compartilhamento do iPhone com o WhatsApp entre as primeiras opções (`share`). A pessoa
// escolhe a conversa e envia; o texto vai junto como legenda da foto. Só existe no app (não
// no teclado).
#import <React/RCTBridgeModule.h>
#import <UIKit/UIKit.h>
#import "KeyconSmartVideo.h"

@interface KeyconShare : NSObject <RCTBridgeModule>
@end

@implementation KeyconShare

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

/// A tela de cima de tudo (para abrir o compartilhamento por cima).
static UIViewController *KeyconTopController(void)
{
  UIWindow *window = nil;
  for (UIScene *scene in UIApplication.sharedApplication.connectedScenes) {
    if (![scene isKindOfClass:UIWindowScene.class]) continue;
    for (UIWindow *w in ((UIWindowScene *)scene).windows) {
      if (w.isKeyWindow) {
        window = w;
        break;
      }
    }
    if (window) break;
  }
  UIViewController *vc = window.rootViewController;
  while (vc.presentedViewController) vc = vc.presentedViewController;
  return vc;
}

/// Os arquivos dos envios, para o compartilhamento do iPhone.
static NSURL *KeyconShareRoot(void)
{
  return [[NSURL fileURLWithPath:NSTemporaryDirectory() isDirectory:YES] URLByAppendingPathComponent:@"keycon-share" isDirectory:YES];
}

/// Apaga os dos envios de mais de 1 h atrás (os de um compartilhamento ainda aberto ficam).
static void KeyconShareSweep(void)
{
  NSFileManager *fm = NSFileManager.defaultManager;
  for (NSURL *old in [fm contentsOfDirectoryAtURL:KeyconShareRoot() includingPropertiesForKeys:@[ NSURLContentModificationDateKey ] options:0 error:nil]) {
    NSDate *date = nil;
    [old getResourceValue:&date forKey:NSURLContentModificationDateKey error:nil];
    if (!date || -date.timeIntervalSinceNow > 60 * 60) [fm removeItemAtURL:old error:nil];
  }
}

/// Uma pasta para cada arquivo: dois podem ter o mesmo nome.
static NSURL *KeyconShareTarget(NSString *name)
{
  NSURL *dir = [KeyconShareRoot() URLByAppendingPathComponent:NSUUID.UUID.UUIDString isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return [dir URLByAppendingPathComponent:name.length ? name : @"arquivo"];
}

/// O vídeo que já está pronto neste iPhone: uma cópia dele, com o nome do arquivo (nada a baixar).
static NSURL *_Nullable KeyconReadyVideo(NSURL *url)
{
  NSURL *ready = [KeyconSmartVideo readyFileForURL:url];
  if (!ready) return nil;
  NSString *name = url.lastPathComponent.stringByDeletingPathExtension;
  NSURL *target = KeyconShareTarget([(name.length ? name : @"video") stringByAppendingPathExtension:ready.pathExtension]);
  return [NSFileManager.defaultManager copyItemAtURL:ready toURL:target error:nil] ? target : nil;
}

/// Baixa um arquivo para a pasta temporária, com a extensão certa (o WhatsApp olha o tipo).
static void KeyconDownload(NSURL *url, void (^done)(NSURL *_Nullable file))
{
  [[NSURLSession.sharedSession downloadTaskWithURL:url
                                 completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
    NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 200;
    if (error || !location || status < 200 || status >= 300) {
      done(nil);
      return;
    }
    NSURL *target = KeyconShareTarget(response.suggestedFilename.length ? response.suggestedFilename : url.lastPathComponent);
    NSError *moveError = nil;
    [NSFileManager.defaultManager moveItemAtURL:location toURL:target error:&moveError];
    done(moveError ? nil : target);
  }] resume];
}

/// Deixa os arquivos neste iPhone e devolve o caminho de cada um. O vídeo que já tem a versão
/// pronta para a conversa nem é baixado (`original` = os bytes como estão no Locker).
RCT_EXPORT_METHOD(fetch:(NSArray<NSString *> *)urls
                  original:(BOOL)original
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  KeyconShareSweep();
  NSMutableArray<NSURL *> *remote = [NSMutableArray array];
  for (NSString *u in urls) {
    NSURL *url = [NSURL URLWithString:u];
    if (url) [remote addObject:url];
  }
  if (remote.count == 0) {
    reject(@"E_SHARE", @"Nenhum arquivo para enviar.", nil);
    return;
  }

  NSMutableArray *files = [NSMutableArray arrayWithCapacity:remote.count];
  for (NSUInteger i = 0; i < remote.count; i++) [files addObject:NSNull.null];
  dispatch_group_t group = dispatch_group_create();
  for (NSUInteger i = 0; i < remote.count; i++) {
    NSURL *ready = original ? nil : KeyconReadyVideo(remote[i]);
    if (ready) {
      @synchronized(files) {
        files[i] = ready;
      }
      continue;
    }
    dispatch_group_enter(group);
    KeyconDownload(remote[i], ^(NSURL *file) {
      @synchronized(files) {
        if (file) files[i] = file;
      }
      dispatch_group_leave(group);
    });
  }

  dispatch_group_notify(group, dispatch_get_main_queue(), ^{
    NSMutableArray<NSString *> *paths = [NSMutableArray array];
    for (id f in files) {
      if (f != NSNull.null) [paths addObject:((NSURL *)f).path];
    }
    // Faltou um: o envio não sai pela metade (a mesma regra do teclado)
    if (paths.count == urls.count) resolve(paths);
    else reject(@"E_SHARE", @"Não foi possível baixar o arquivo. Confira a internet.", nil);
  });
}

/// Abre o compartilhamento com os arquivos que `fetch` deixou no iPhone.
RCT_EXPORT_METHOD(share:(NSArray<NSString *> *)paths
                  caption:(NSString *)caption
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async(dispatch_get_main_queue(), ^{
    NSMutableArray *items = [NSMutableArray array];
    for (NSString *path in paths) [items addObject:[NSURL fileURLWithPath:path]];
    if (caption.length) [items addObject:caption];

    UIViewController *top = KeyconTopController();
    if (!top) {
      reject(@"E_SHARE", @"Não foi possível abrir o compartilhamento.", nil);
      return;
    }
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:items applicationActivities:nil];
    sheet.popoverPresentationController.sourceView = top.view;
    sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(top.view.bounds), CGRectGetMaxY(top.view.bounds) - 1, 1, 1);
    sheet.completionWithItemsHandler = ^(UIActivityType activityType, BOOL completed, NSArray *returned, NSError *error) {
      resolve(completed ? @"shared" : @"cancelled");
    };
    [top presentViewController:sheet animated:YES completion:nil];
  });
}

@end
