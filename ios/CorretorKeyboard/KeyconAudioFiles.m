// KeyconAudioFiles (iOS, só no app) — os áudios dos Atalhos no app Arquivos do iPhone.
// ---------------------------------------------------------------------------
// Uma cópia de cada áudio fica em Arquivos › No Meu iPhone › KEYCON, com o nome do atalho. De lá
// qualquer conversa pega o arquivo. Vai em OGG, como mensagem de voz (KeyconVoiceNote).
//
//   sync([{ id, url, name }]) → deixa a pasta igual à lista: baixa o que falta, troca o nome, tira o
//                               que saiu. Lista vazia (saiu da conta) = tira todos.
//
// Só mexe nos arquivos que ele mesmo pôs (a lista fica em NSUserDefaults): o que a pessoa guardou
// na pasta continua lá.
#import "KeyconVoiceNote.h"
#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import <stdatomic.h>

static NSString *const kListKey = @"keycon.audioFiles";

// MARK: pasta
/// O nome do atalho, sem o que um nome de arquivo não aceita.
static NSString *KeyconAudioName(NSString *title)
{
  NSMutableCharacterSet *bad = [NSMutableCharacterSet characterSetWithCharactersInString:@"/\\:*?\"<>|"];
  [bad formUnionWithCharacterSet:NSCharacterSet.newlineCharacterSet];
  [bad formUnionWithCharacterSet:NSCharacterSet.controlCharacterSet];
  NSString *name = [[title componentsSeparatedByCharactersInSet:bad] componentsJoinedByString:@"-"];
  name = [name stringByTrimmingCharactersInSet:[NSCharacterSet characterSetWithCharactersInString:@". "]];
  if (name.length > 60) name = [name substringWithRange:[name rangeOfComposedCharacterSequencesForRange:NSMakeRange(0, 60)]];
  return name.length ? name : @"Audio";
}

/// Um nome livre na pasta: "Preço.m4a", "Preço 2.m4a"...
static NSURL *KeyconFreeFile(NSURL *folder, NSString *name, NSString *extension)
{
  for (NSInteger i = 1;; i++) {
    NSString *full = i == 1 ? name : [NSString stringWithFormat:@"%@ %ld", name, (long)i];
    NSURL *file = [folder URLByAppendingPathComponent:[full stringByAppendingPathExtension:extension]];
    if (![NSFileManager.defaultManager fileExistsAtPath:file.path]) return file;
  }
}

/// Deixa a pasta igual à lista. `known`: o que ele já pôs ({ id: { url, name, file } }), mudado aqui
/// mesmo. `fetch` baixa um link e devolve o arquivo temporário, com a extensão certa (nil = falhou,
/// fica para a próxima).
/// `current` responde NO quando já chegou uma lista mais nova.
static void KeyconSyncAudios(NSURL *folder, NSArray<NSDictionary *> *items, NSMutableDictionary<NSString *, NSDictionary *> *known,
                             NSURL * (^fetch)(NSURL *), BOOL (^current)(void), void (^changed)(void))
{
  NSFileManager *fm = NSFileManager.defaultManager;
  NSMutableDictionary<NSString *, NSDictionary *> *wanted = [NSMutableDictionary dictionary];
  for (NSDictionary *item in items) {
    if ([item[@"id"] isKindOfClass:NSString.class] && [item[@"url"] isKindOfClass:NSString.class]) wanted[item[@"id"]] = item;
  }
  for (NSString *key in known.allKeys) {
    if ([wanted[key][@"url"] isEqual:known[key][@"url"]]) continue;
    [fm removeItemAtURL:[folder URLByAppendingPathComponent:known[key][@"file"]] error:nil];
    [known removeObjectForKey:key];
    changed();
  }
  for (NSDictionary *item in items) {
    NSString *key = item[@"id"];
    if (wanted[key] != item) continue;
    if (!current()) return;
    NSString *name = KeyconAudioName([item[@"name"] isKindOfClass:NSString.class] ? item[@"name"] : @"");
    NSDictionary *old = known[key];
    NSURL *file = old ? [folder URLByAppendingPathComponent:old[@"file"]] : nil;
    if (file && [fm fileExistsAtPath:file.path]) {
      if ([old[@"name"] isEqual:name]) continue;
      NSURL *target = KeyconFreeFile(folder, name, file.pathExtension);
      if (![fm moveItemAtURL:file toURL:target error:nil]) continue;
      file = target;
    } else {
      NSURL *url = [NSURL URLWithString:item[@"url"]];
      NSURL *part = url ? fetch(url) : nil;
      if (!part) continue;
      file = KeyconFreeFile(folder, name, part.pathExtension);
      BOOL moved = [fm moveItemAtURL:part toURL:file error:nil];
      if (!moved) {
        [fm removeItemAtURL:part error:nil];
        continue;
      }
      // O original está na nuvem: não ocupa o backup do iPhone
      [file setResourceValue:@YES forKey:NSURLIsExcludedFromBackupKey error:nil];
    }
    known[key] = @{ @"url" : item[@"url"], @"name" : name, @"file" : file.lastPathComponent };
    changed();
  }
}
// MARK: fim da pasta

@interface KeyconAudioFiles : NSObject <RCTBridgeModule>
@end

@implementation KeyconAudioFiles

static atomic_int latest = 0;

RCT_EXPORT_MODULE(KeyconAudioFiles)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

- (dispatch_queue_t)methodQueue
{
  static dispatch_queue_t q;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    q = dispatch_queue_create("com.keycon.audiofiles.calls", DISPATCH_QUEUE_SERIAL);
  });
  return q;
}

+ (dispatch_queue_t)work
{
  static dispatch_queue_t q;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    q = dispatch_queue_create("com.keycon.audiofiles", dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_UTILITY, 0));
  });
  return q;
}

/// Baixa um áudio e espera por ele (roda na fila própria). nil = não deu.
+ (NSURL *)fetch:(NSURL *)url
{
  __block NSURL *part = nil;
  dispatch_semaphore_t done = dispatch_semaphore_create(0);
  [[NSURLSession.sharedSession downloadTaskWithURL:url completionHandler:^(NSURL *location, NSURLResponse *response, NSError *error) {
    NSInteger status = [response isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)response).statusCode : 200;
    if (location && status >= 200 && status < 300) {
      NSURL *kept = [[NSURL fileURLWithPath:NSTemporaryDirectory()] URLByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:url.pathExtension.length ? url.pathExtension.lowercaseString : @"m4a"]];
      if ([NSFileManager.defaultManager moveItemAtURL:location toURL:kept error:nil]) part = kept;
    }
    dispatch_semaphore_signal(done);
  }] resume];
  dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
  NSURL *voice = part ? [KeyconVoiceNote voiceNoteFrom:part] : nil;
  if (voice && ![voice isEqual:part]) [NSFileManager.defaultManager removeItemAtURL:part error:nil];
  return voice ?: part;
}

RCT_EXPORT_METHOD(sync:(NSArray<NSDictionary *> *)items)
{
  int mine = atomic_fetch_add(&latest, 1) + 1;
  dispatch_async([KeyconAudioFiles work], ^{
    if (atomic_load(&latest) != mine) return;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSMutableDictionary *known = [([defaults dictionaryForKey:kListKey] ?: @{}) mutableCopy];
    NSURL *folder = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory inDomains:NSUserDomainMask].firstObject;
    // Pasta interna do app: não é para a pessoa mexer
    [[folder URLByAppendingPathComponent:@"mmkv"] setResourceValue:@YES forKey:NSURLIsHiddenKey error:nil];
    KeyconSyncAudios(folder, items, known, ^NSURL *(NSURL *url) { return [KeyconAudioFiles fetch:url]; },
                     ^BOOL { return atomic_load(&latest) == mine; },
                     ^{ [defaults setObject:known forKey:kListKey]; });
  });
}

@end
