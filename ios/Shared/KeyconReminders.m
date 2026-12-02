// KeyconReminders (iOS) — avisos (notificações) da agenda, no app e no teclado.
// Mesma API JS do RemindersModule.kt: schedule, cancel, cancelAll, sync,
// requestPermission, canScheduleExact, openExactAlarmSettings, consumeTap.
//
// Cada aviso é um pedido do UNUserNotificationCenter com o id "keycon-agenda-<id do
// compromisso>" e gatilho de calendário (dia e hora no fuso do aparelho). sync()
// recebe a lista inteira: tira os pedidos que sobraram e marca os que faltam ou
// mudaram. A permissão só é pedida pelo app (a extensão do teclado não mostra o
// pedido); o toque no aviso é tratado no AppDelegate, que guarda o toque em
// NSUserDefaults (lido aqui por consumeTap).
#import <React/RCTBridgeModule.h>
#import <UserNotifications/UserNotifications.h>

static NSString *const kKeyconReminderPrefix = @"keycon-agenda-";
static NSString *const kKeyconReminderTapKey = @"KeyconReminderTapped";

@interface KeyconReminders : NSObject <RCTBridgeModule>
@end

@implementation KeyconReminders

RCT_EXPORT_MODULE(KeyconReminders)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

/// Rodando dentro da extensão do teclado (.appex)?
static BOOL KeyconIsExtension(void)
{
  return [[[NSBundle mainBundle] bundlePath] hasSuffix:@".appex"];
}

static NSString *KeyconIdentifier(NSString *itemId)
{
  return [kKeyconReminderPrefix stringByAppendingString:itemId];
}

/// O pedido de notificação de um aviso (nil se a hora já passou).
static UNNotificationRequest *KeyconRequest(NSString *itemId, double atMs, NSString *title, NSString *body)
{
  NSDate *date = [NSDate dateWithTimeIntervalSince1970:atMs / 1000.0];
  if ([date timeIntervalSinceNow] <= 0) return nil;
  UNMutableNotificationContent *content = [UNMutableNotificationContent new];
  content.title = title ?: @"";
  content.body = body ?: @"";
  content.sound = [UNNotificationSound defaultSound];
  content.threadIdentifier = @"keycon-agenda";
  content.userInfo = @{ @"keyconTab" : @"agenda", @"itemId" : itemId, @"at" : @(atMs) };
  NSDateComponents *parts = [[NSCalendar currentCalendar]
      components:(NSCalendarUnitYear | NSCalendarUnitMonth | NSCalendarUnitDay | NSCalendarUnitHour | NSCalendarUnitMinute | NSCalendarUnitSecond)
        fromDate:date];
  UNCalendarNotificationTrigger *trigger = [UNCalendarNotificationTrigger triggerWithDateMatchingComponents:parts repeats:NO];
  return [UNNotificationRequest requestWithIdentifier:KeyconIdentifier(itemId) content:content trigger:trigger];
}

RCT_EXPORT_METHOD(schedule:(NSString *)itemId
                  at:(double)atMs
                  title:(NSString *)title
                  body:(NSString *)body
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  UNNotificationRequest *request = KeyconRequest(itemId, atMs, title, body);
  if (!request) {
    [center removePendingNotificationRequestsWithIdentifiers:@[ KeyconIdentifier(itemId) ]];
    resolve(@NO);
    return;
  }
  [center addNotificationRequest:request
           withCompletionHandler:^(NSError *_Nullable error) {
             resolve(@(error == nil));
           }];
}

RCT_EXPORT_METHOD(cancel:(NSString *)itemId resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  [center removePendingNotificationRequestsWithIdentifiers:@[ KeyconIdentifier(itemId) ]];
  resolve(@YES);
}

RCT_EXPORT_METHOD(cancelAll:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest *> *requests) {
    NSMutableArray<NSString *> *ids = [NSMutableArray array];
    for (UNNotificationRequest *r in requests) {
      if ([r.identifier hasPrefix:kKeyconReminderPrefix]) [ids addObject:r.identifier];
    }
    if (ids.count) [center removePendingNotificationRequestsWithIdentifiers:ids];
    resolve(@YES);
  }];
}

/// A lista inteira de avisos ([{ id, at, title, body }]).
RCT_EXPORT_METHOD(sync:(NSArray *)list resolver:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  NSMutableDictionary<NSString *, NSDictionary *> *wanted = [NSMutableDictionary dictionary];
  for (id entry in list) {
    if (![entry isKindOfClass:[NSDictionary class]]) continue;
    NSDictionary *item = entry;
    if (![item[@"id"] isKindOfClass:[NSString class]] || ![item[@"at"] isKindOfClass:[NSNumber class]]) continue;
    wanted[KeyconIdentifier(item[@"id"])] = item;
  }
  [center getPendingNotificationRequestsWithCompletionHandler:^(NSArray<UNNotificationRequest *> *requests) {
    NSMutableArray<NSString *> *stale = [NSMutableArray array];
    NSMutableSet<NSString *> *unchanged = [NSMutableSet set];
    for (UNNotificationRequest *r in requests) {
      if (![r.identifier hasPrefix:kKeyconReminderPrefix]) continue;
      NSDictionary *item = wanted[r.identifier];
      if (!item) {
        [stale addObject:r.identifier];
        continue;
      }
      // Mesmo horário e mesmo texto: não precisa marcar de novo
      NSNumber *at = r.content.userInfo[@"at"];
      NSString *title = [item[@"title"] isKindOfClass:[NSString class]] ? item[@"title"] : @"";
      NSString *body = [item[@"body"] isKindOfClass:[NSString class]] ? item[@"body"] : @"";
      if ([at isKindOfClass:[NSNumber class]] && at.doubleValue == [item[@"at"] doubleValue] && [r.content.title isEqualToString:title] &&
          [r.content.body isEqualToString:body]) {
        [unchanged addObject:r.identifier];
      }
    }
    if (stale.count) [center removePendingNotificationRequestsWithIdentifiers:stale];
    [wanted enumerateKeysAndObjectsUsingBlock:^(NSString *identifier, NSDictionary *item, BOOL *stop) {
      if ([unchanged containsObject:identifier]) return;
      NSString *title = [item[@"title"] isKindOfClass:[NSString class]] ? item[@"title"] : @"";
      NSString *body = [item[@"body"] isKindOfClass:[NSString class]] ? item[@"body"] : @"";
      UNNotificationRequest *request = KeyconRequest(item[@"id"], [item[@"at"] doubleValue], title, body);
      if (request) [center addNotificationRequest:request withCompletionHandler:nil];
    }];
    resolve(@YES);
  }];
}

/// App: pede a permissão (o iPhone só pergunta uma vez). Teclado: só diz se pode avisar.
RCT_EXPORT_METHOD(requestPermission:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  UNUserNotificationCenter *center = [UNUserNotificationCenter currentNotificationCenter];
  if (KeyconIsExtension()) {
    [center getNotificationSettingsWithCompletionHandler:^(UNNotificationSettings *settings) {
      resolve(@(settings.authorizationStatus == UNAuthorizationStatusAuthorized));
    }];
    return;
  }
  [center requestAuthorizationWithOptions:(UNAuthorizationOptionAlert | UNAuthorizationOptionSound | UNAuthorizationOptionBadge)
                        completionHandler:^(BOOL granted, NSError *_Nullable error) {
                          resolve(@(granted));
                        }];
}

/// Só no Android ("Alarmes e lembretes"): no iPhone o aviso já toca na hora.
RCT_EXPORT_METHOD(canScheduleExact:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@YES);
}

RCT_EXPORT_METHOD(openExactAlarmSettings:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  resolve(@NO);
}

/// A pessoa tocou num aviso (o AppDelegate guardou)? Lê e apaga.
RCT_EXPORT_METHOD(consumeTap:(RCTPromiseResolveBlock)resolve rejecter:(RCTPromiseRejectBlock)reject)
{
  NSUserDefaults *defaults = [NSUserDefaults standardUserDefaults];
  BOOL tapped = [defaults boolForKey:kKeyconReminderTapKey];
  if (tapped) [defaults removeObjectForKey:kKeyconReminderTapKey];
  resolve(@(tapped));
}

@end
