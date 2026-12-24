// KeyconFileChunk (iOS) — envio de arquivos grandes do Locker, no APP e no TECLADO.
// ---------------------------------------------------------------------------
// Mesma API JS do FileChunkModule.kt. O JS manda o arquivo em partes (multipart
// do R2) e, para não carregar um vídeo de vários GB inteiro na memória (o teclado
// do iPhone tem pouca), pede aqui um pedaço por vez:
//   size(uri)                  → tamanho do arquivo
//   chunk(uri, offset, length) → "file://..." com só aquele trecho (no cache)
//   remove(path)               → apaga o trecho depois de enviado
//
// Este arquivo entra nos dois alvos (ios/project.yml: pasta Shared).
#import <Foundation/Foundation.h>
#import <ImageIO/ImageIO.h>
#import <React/RCTBridgeModule.h>

static NSString *const kChunksDir = @"upload-chunks";

@interface KeyconFileChunk : NSObject <RCTBridgeModule>
@end

@implementation KeyconFileChunk

RCT_EXPORT_MODULE(KeyconFileChunk)

+ (BOOL)requiresMainQueueSetup
{
  return NO;
}

+ (dispatch_queue_t)queue
{
  static dispatch_queue_t q;
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    q = dispatch_queue_create("com.keycon.filechunk", DISPATCH_QUEUE_SERIAL);
  });
  return q;
}

+ (NSURL *)fileURLFor:(NSString *)uri
{
  if ([uri hasPrefix:@"/"]) return [NSURL fileURLWithPath:uri];
  NSURL *url = [NSURL URLWithString:uri];
  if (!url) url = [NSURL fileURLWithPath:[uri stringByRemovingPercentEncoding] ?: uri];
  return url.isFileURL ? url : nil;
}

+ (NSURL *)chunksDir
{
  NSURL *dir = [[[NSFileManager defaultManager] URLsForDirectory:NSCachesDirectory inDomains:NSUserDomainMask].firstObject
      URLByAppendingPathComponent:kChunksDir isDirectory:YES];
  [[NSFileManager defaultManager] createDirectoryAtURL:dir withIntermediateDirectories:YES attributes:nil error:nil];
  return dir;
}

RCT_EXPORT_METHOD(size:(NSString *)uri
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async([KeyconFileChunk queue], ^{
    NSURL *url = [KeyconFileChunk fileURLFor:uri];
    NSDictionary *attrs = url ? [[NSFileManager defaultManager] attributesOfItemAtPath:url.path error:nil] : nil;
    if (!attrs) {
      reject(@"chunk_size", @"Não foi possível ler o arquivo.", nil);
      return;
    }
    resolve(@([attrs fileSize]));
  });
}

RCT_EXPORT_METHOD(chunk:(NSString *)uri
                  offset:(double)offset
                  length:(double)length
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async([KeyconFileChunk queue], ^{
    @autoreleasepool {
      NSURL *url = [KeyconFileChunk fileURLFor:uri];
      NSError *error = nil;
      NSFileHandle *input = url ? [NSFileHandle fileHandleForReadingFromURL:url error:&error] : nil;
      if (!input) {
        reject(@"chunk_read", @"Não foi possível ler o arquivo.", error);
        return;
      }
      NSURL *out = [[KeyconFileChunk chunksDir] URLByAppendingPathComponent:
          [[[NSUUID UUID] UUIDString] stringByAppendingString:@".part"]];
      [[NSFileManager defaultManager] createFileAtPath:out.path contents:nil attributes:nil];
      NSFileHandle *output = [NSFileHandle fileHandleForWritingToURL:out error:&error];
      if (!output) {
        [input closeFile];
        reject(@"chunk_read", @"Não foi possível preparar o envio.", error);
        return;
      }
      @try {
        [input seekToFileOffset:(unsigned long long)offset];
        unsigned long long left = (unsigned long long)length;
        // Aos poucos (1 MB por vez): a memória fica baixa mesmo no teclado
        while (left > 0) {
          @autoreleasepool {
            NSUInteger step = (NSUInteger)MIN(left, (unsigned long long)(1024 * 1024));
            NSData *data = [input readDataOfLength:step];
            if (data.length == 0) break;
            [output writeData:data];
            left -= data.length;
          }
        }
      } @catch (NSException *e) {
        [input closeFile];
        [output closeFile];
        [[NSFileManager defaultManager] removeItemAtURL:out error:nil];
        reject(@"chunk_read", @"Não foi possível ler o arquivo.", nil);
        return;
      }
      [input closeFile];
      [output closeFile];
      resolve(out.absoluteString);
    }
  });
}

RCT_EXPORT_METHOD(remove:(NSString *)path
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  NSURL *url = [KeyconFileChunk fileURLFor:path];
  // Só apaga os pedaços temporários (nunca o arquivo da pessoa)
  if (url && [url.URLByDeletingLastPathComponent.lastPathComponent isEqualToString:kChunksDir]) {
    [[NSFileManager defaultManager] removeItemAtURL:url error:nil];
  }
  resolve(@YES);
}

// A foto em JPEG, no máximo 2048 px, já em pé (o HEIC do iPhone nem todo Android mostra)
RCT_EXPORT_METHOD(toJpeg:(NSString *)uri
                  resolver:(RCTPromiseResolveBlock)resolve
                  rejecter:(RCTPromiseRejectBlock)reject)
{
  dispatch_async([KeyconFileChunk queue], ^{
    @autoreleasepool {
      NSURL *url = [KeyconFileChunk fileURLFor:uri];
      CGImageSourceRef source = url ? CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL) : NULL;
      NSDictionary *options = @{
        (__bridge id)kCGImageSourceCreateThumbnailFromImageAlways : @YES,
        (__bridge id)kCGImageSourceCreateThumbnailWithTransform : @YES,
        (__bridge id)kCGImageSourceThumbnailMaxPixelSize : @2048,
      };
      CGImageRef image = source ? CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options) : NULL;
      if (source) CFRelease(source);
      NSURL *out = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:[NSUUID.UUID.UUIDString stringByAppendingPathExtension:@"jpg"]]];
      CGImageDestinationRef destination = image ? CGImageDestinationCreateWithURL((__bridge CFURLRef)out, CFSTR("public.jpeg"), 1, NULL) : NULL;
      BOOL ok = NO;
      if (destination) {
        CGImageDestinationAddImage(destination, image, (__bridge CFDictionaryRef)@{(__bridge id)kCGImageDestinationLossyCompressionQuality : @0.8});
        ok = CGImageDestinationFinalize(destination);
        CFRelease(destination);
      }
      if (image) CGImageRelease(image);
      if (ok) resolve(out.absoluteString);
      else reject(@"E_IMAGE", @"O arquivo escolhido não pôde ser lido.", nil);
    }
  });
}

@end
