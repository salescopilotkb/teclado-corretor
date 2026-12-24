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
#import "KeyconVideoEncoder.h"

@interface KeyconShare : NSObject <RCTBridgeModule>
@end

@implementation KeyconShare

RCT_EXPORT_MODULE();

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

/// As pastas que ainda podem ser lidas: as que estão baixando e as de um compartilhamento aberto.
static NSMutableSet<NSString *> *gInUse;

+ (void)initialize
{
  if (self == KeyconShare.class) gInUse = [NSMutableSet set];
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

/// Uma pasta para cada arquivo: dois podem ter o mesmo nome.
static NSURL *KeyconShareTarget(NSString *name)
{
  NSString *folder = NSUUID.UUID.UUIDString;
  @synchronized(gInUse) {
    [gInUse addObject:folder];
  }
  NSURL *dir = [KeyconShareRoot() URLByAppendingPathComponent:folder isDirectory:YES];
  [NSFileManager.defaultManager createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return [dir URLByAppendingPathComponent:name.length ? name : @"arquivo"];
}

/// O envio destes arquivos terminou. Eles saem no próximo: o app escolhido ainda pode estar lendo.
static void KeyconShareFinished(NSArray<NSString *> *paths)
{
  @synchronized(gInUse) {
    for (NSString *path in paths) [gInUse removeObject:path.stringByDeletingLastPathComponent.lastPathComponent];
  }
}

/// Apaga os arquivos dos envios que já terminaram.
static void KeyconShareSweep(void)
{
  NSFileManager *fm = NSFileManager.defaultManager;
  @synchronized(gInUse) {
    for (NSURL *old in [fm contentsOfDirectoryAtURL:KeyconShareRoot() includingPropertiesForKeys:nil options:0 error:nil]) {
      if (![gInUse containsObject:old.lastPathComponent]) [fm removeItemAtURL:old error:nil];
    }
  }
}

/// O vídeo que já está pronto neste iPhone: uma cópia dele, com o nome do arquivo (nada a baixar).
static NSURL *_Nullable KeyconReadyVideo(NSURL *url)
{
  NSURL *ready = [KeyconSmartVideo readyFileForURL:url];
  if (!ready) return nil;
  NSString *name = url.lastPathComponent.stringByDeletingPathExtension;
  NSURL *target = KeyconShareTarget([(name.length ? name : @"video") stringByAppendingPathExtension:ready.pathExtension]);
  if ([NSFileManager.defaultManager copyItemAtURL:ready toURL:target error:nil]) return target;
  KeyconShareFinished(@[ target.path ]);
  return nil;
}

/// Baixa um arquivo para a pasta temporária, com a extensão certa (o WhatsApp olha o tipo). Espera
/// terminar. `full` = o iPhone ficou sem espaço no meio.
static NSURL *_Nullable KeyconDownload(NSURL *url, BOOL *full)
{
  __block NSURL *file = nil;
  __block BOOL noSpace = NO;
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  [KeyconSmartVideo countShareDownload:1];
  [[NSURLSession.sharedSession downloadTaskWithURL:url
                                 completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
    NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 200;
    if (!error && location && status >= 200 && status < 300) {
      NSURL *target = KeyconShareTarget(response.suggestedFilename.length ? response.suggestedFilename : url.lastPathComponent);
      if ([NSFileManager.defaultManager moveItemAtURL:location toURL:target error:nil]) file = target;
      else KeyconShareFinished(@[ target.path ]);
    }
    noSpace = KeyconVideoDiskIsFull(error);
    dispatch_semaphore_signal(done);
  }] resume];
  dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
  [KeyconSmartVideo countShareDownload:-1];
  *full = noSpace;
  return file;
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
  // 4 por vez, como o iPhone deixa por servidor: para quem espera na fila dele também corre o
  // minuto sem resposta, e numa internet lenta os últimos falhavam
  NSOperationQueue *queue = [NSOperationQueue new];
  queue.maxConcurrentOperationCount = 4;
  __block BOOL full = NO;
  for (NSUInteger i = 0; i < remote.count; i++) {
    [queue addOperationWithBlock:^{
      BOOL noSpace = NO;
      NSURL *file = (original ? nil : KeyconReadyVideo(remote[i])) ?: KeyconDownload(remote[i], &noSpace);
      @synchronized(files) {
        if (file) files[i] = file;
        if (noSpace) full = YES;
      }
    }];
  }

  [queue addBarrierBlock:^{
    NSMutableArray<NSString *> *paths = [NSMutableArray array];
    for (id f in files) {
      if (f != NSNull.null) [paths addObject:((NSURL *)f).path];
    }
    // Faltou um: o envio não sai pela metade (a mesma regra do teclado)
    if (paths.count == urls.count) {
      resolve(paths);
      return;
    }
    KeyconShareFinished(paths);
    KeyconShareSweep();
    if (full) {
      [KeyconSmartVideo dropStrandedParts];
      reject(@"E_SHARE", @"Falta espaço no iPhone para baixar o arquivo.", nil);
      return;
    }
    reject(@"E_SHARE", @"Não foi possível baixar o arquivo. Confira a internet.", nil);
  }];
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
      KeyconShareFinished(paths);
      reject(@"E_SHARE", @"Não foi possível abrir o compartilhamento.", nil);
      return;
    }
    UIActivityViewController *sheet = [[UIActivityViewController alloc] initWithActivityItems:items applicationActivities:nil];
    sheet.popoverPresentationController.sourceView = top.view;
    sheet.popoverPresentationController.sourceRect = CGRectMake(CGRectGetMidX(top.view.bounds), CGRectGetMaxY(top.view.bounds) - 1, 1, 1);
    sheet.completionWithItemsHandler = ^(UIActivityType activityType, BOOL completed, NSArray *returned, NSError *error) {
      KeyconShareFinished(paths);
      resolve(completed ? @"shared" : @"cancelled");
    };
    [top presentViewController:sheet animated:YES completion:nil];
  });
}

@end
