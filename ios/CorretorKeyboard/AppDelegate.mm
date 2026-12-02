#import "AppDelegate.h"

#import <React/RCTBundleURLProvider.h>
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
  // Antes de terminar de abrir: o toque num aviso com o app fechado chega por aqui
  [UNUserNotificationCenter currentNotificationCenter].delegate = self;

  return [super application:application didFinishLaunchingWithOptions:launchOptions];
}

// Links keycon://... (o teclado abre o app numa tela): entregues ao Linking do JS
- (BOOL)application:(UIApplication *)application
            openURL:(NSURL *)url
            options:(NSDictionary<UIApplicationOpenURLOptionsKey, id> *)options
{
  return [RCTLinkingManager application:application openURL:url options:options];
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
