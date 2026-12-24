#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
#import <React/RCTConstants.h>
#import <React/RCTLinkingManager.h>
#import <UserNotifications/UserNotifications.h>

/**
 * App principal do KEYCON no iPhone (login, catálogo, configurações).
 * Abre o componente "CorretorApp" do index.js; o teclado (extensão) abre o
 * "CorretorKeyboard" do mesmo bundle, num processo separado.
 */
// Avisos da agenda (ios/Shared/KeyconReminders.m): o app mostra o aviso mesmo aberto
// e o toque nele abre a Agenda
@interface AppDelegate () <UNUserNotificationCenterDelegate>
@end

@implementation AppDelegate

- (BOOL)application:(UIApplication *)application didFinishLaunchingWithOptions:(NSDictionary *)launchOptions
{
  self.moduleName = @"CorretorApp";
  self.initialProps = @{};
  // A janela nasce na cena (SceneDelegate, no fim deste arquivo), não aqui
  self.automaticallyLoadReactNativeWindow = NO;
  // Antes de terminar de abrir: o toque num aviso com o app fechado chega por aqui
  [UNUserNotificationCenter currentNotificationCenter].delegate = self;

  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

// Aviso chegou com o app aberto: mostra o banner mesmo assim
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
       willPresentNotification:(UNNotification *)notification
         withCompletionHandler:(void (^)(UNNotificationPresentationOptions options))completionHandler
{
  completionHandler(UNNotificationPresentationOptionBanner | UNNotificationPresentationOptionList | UNNotificationPresentationOptionSound);
}

// Tocou no aviso: guarda o toque (o JS lê ao abrir, mesmo com o app que estava
// fechado) e manda o link keycon://agenda (app já aberto)
- (void)userNotificationCenter:(UNUserNotificationCenter *)center
    didReceiveNotificationResponse:(UNNotificationResponse *)response
             withCompletionHandler:(void (^)(void))completionHandler
{
  NSString *tab = response.notification.request.content.userInfo[@"keyconTab"];
  if ([tab isKindOfClass:[NSString class]] && [tab isEqualToString:@"agenda"]) {
    [[NSUserDefaults standardUserDefaults] setBool:YES forKey:@"KeyconReminderTapped"];
    [RCTLinkingManager application:[UIApplication sharedApplication] openURL:[NSURL URLWithString:@"keycon://agenda"] options:@{}];
  }
  completionHandler();
}

- (NSURL *)sourceURLForBridge:(RCTBridge *)bridge
{
  return [self bundleURL];
}

- (NSURL *)bundleURL
{
#if DEBUG
  return [[RCTBundleURLProvider sharedSettings] jsBundleURLForBundleRoot:@"index"];
#else
  return [[NSBundle mainBundle] URLForResource:@"main" withExtension:@"jsbundle"];
#endif
}

@end

/**
 * Cena única do app. Desde o SDK do iOS 27 o iPhone fecha, ao abrir, o app que não
 * usa o ciclo de vida de cenas. Declarada em UIApplicationSceneManifest (Info.plist).
 */
@interface SceneDelegate : UIResponder <UIWindowSceneDelegate>
@property (nonatomic, strong) UIWindow *window;
@end

@implementation SceneDelegate

- (void)scene:(UIScene *)scene
    willConnectToSession:(UISceneSession *)session
                 options:(UISceneConnectionOptions *)connectionOptions
{
  if (![scene isKindOfClass:[UIWindowScene class]]) {
    return;
  }
  AppDelegate *app = (AppDelegate *)[UIApplication sharedApplication].delegate;

  // Se o iPhone recriar a cena com o app vivo, a tela que já existe continua
  UIViewController *root = app.window.rootViewController;
  if (root == nil) {
    // App fechado e aberto por um link: o Linking.getInitialURL() do JS lê daqui
    NSURL *url = connectionOptions.URLContexts.anyObject.URL;
    NSDictionary *launchOptions = url ? @{UIApplicationLaunchOptionsURLKey : url} : nil;
    UIView *rootView = [app.rootViewFactory viewWithModuleName:app.moduleName
                                            initialProperties:app.initialProps
                                                launchOptions:launchOptions];
    root = [app createRootViewController];
    [app setRootView:rootView toRootViewController:root];
  } else {
    app.window.rootViewController = nil;
  }

  self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
  self.window.rootViewController = root;
  // O React Native e as bibliotecas procuram a janela no AppDelegate
  app.window = self.window;
  [self.window makeKeyAndVisible];
}

// Links keycon://... com o app já aberto (o teclado abre o app numa tela)
- (void)scene:(UIScene *)scene openURLContexts:(NSSet<UIOpenURLContext *> *)URLContexts
{
  for (UIOpenURLContext *context in URLContexts) {
    [RCTLinkingManager application:[UIApplication sharedApplication] openURL:context.URL options:@{}];
  }
}

- (void)windowScene:(UIWindowScene *)windowScene
    didUpdateCoordinateSpace:(id<UICoordinateSpace>)previousCoordinateSpace
        interfaceOrientation:(UIInterfaceOrientation)previousInterfaceOrientation
             traitCollection:(UITraitCollection *)previousTraitCollection
{
  [[NSNotificationCenter defaultCenter] postNotificationName:RCTWindowFrameDidChangeNotification object:self];
}

@end
