// KeyconVoiceNote (iOS) — o áudio no formato que o WhatsApp trata como mensagem de voz.
// ---------------------------------------------------------------------------
// Encaminhado em M4A ou MP3, o áudio chega como música, sem a velocidade 1x/1,5x/2x. Em OGG com Opus,
// um canal (o formato do microfone do próprio WhatsApp), ele chega com ela. A foto de perfil não vem
// do arquivo: o WhatsApp só a põe no que foi gravado nele.
//
// O iPhone codifica Opus, mas não grava o arquivo OGG: as páginas são montadas aqui (RFC 3533 e
// RFC 7845). Lê e grava aos poucos: o teclado tem pouca memória.
#import "KeyconVoiceNote.h"
#import <AVFoundation/AVFoundation.h>

/// Opus trabalha sempre em 48 kHz; 20 ms por pacote, como o WhatsApp.
static const double kRate = 48000;
static const UInt32 kPacketFrames = 960;
/// Boa também para música; 1 minuto dá menos de 0,5 MB.
static const NSInteger kBitRate = 64000;
/// Pacotes por página: 1 segundo.
static const NSUInteger kPagePackets = 50;

static uint32_t KeyconOggCRC(const uint8_t *bytes, NSUInteger length)
{
  static uint32_t table[256];
  static dispatch_once_t once;
  dispatch_once(&once, ^{
    for (uint32_t i = 0; i < 256; i++) {
      uint32_t r = i << 24;
      for (int k = 0; k < 8; k++) r = (r & 0x80000000u) ? (r << 1) ^ 0x04c11db7u : r << 1;
      table[i] = r;
    }
  });
  uint32_t crc = 0;
  for (NSUInteger i = 0; i < length; i++) crc = (crc << 8) ^ table[((crc >> 24) ^ bytes[i]) & 0xff];
  return crc;
}

static void KeyconPutLE(NSMutableData *data, uint64_t value, int bytes)
{
  for (int i = 0; i < bytes; i++) {
    uint8_t b = (value >> (8 * i)) & 0xff;
    [data appendBytes:&b length:1];
  }
}

/// Escreve as páginas do OGG.
@interface KeyconOggWriter : NSObject
@end

@implementation KeyconOggWriter {
  NSFileHandle *_file;
  uint32_t _serial;
  uint32_t _page;
  NSMutableArray<NSData *> *_packets;
  uint64_t _granule;
  NSUInteger _segments;
}

- (instancetype)initWithFile:(NSFileHandle *)file
{
  if (self = [super init]) {
    _file = file;
    _serial = arc4random();
    _packets = [NSMutableArray array];
  }
  return self;
}

/// `granule`: até que amostra (de 48 kHz) o áudio vai no fim deste pacote.
- (BOOL)add:(NSData *)packet granule:(uint64_t)granule
{
  NSUInteger segments = packet.length / 255 + 1;
  if (_packets.count && (_packets.count >= kPagePackets || _segments + segments > 255) && ![self flush:NO]) return NO;
  [_packets addObject:packet];
  _segments += segments;
  _granule = granule;
  return YES;
}

- (BOOL)flush:(BOOL)last
{
  NSMutableData *page = [NSMutableData dataWithBytes:"OggS" length:4];
  KeyconPutLE(page, 0, 1);
  KeyconPutLE(page, (_page == 0 ? 2 : 0) | (last ? 4 : 0), 1);
  KeyconPutLE(page, _granule, 8);
  KeyconPutLE(page, _serial, 4);
  KeyconPutLE(page, _page++, 4);
  KeyconPutLE(page, 0, 4);
  KeyconPutLE(page, _segments, 1);
  for (NSData *packet in _packets) {
    for (NSUInteger left = packet.length;; left -= 255) {
      KeyconPutLE(page, MIN(left, 255), 1);
      if (left < 255) break;
    }
  }
  for (NSData *packet in _packets) [page appendData:packet];
  uint32_t crc = KeyconOggCRC(page.bytes, page.length);
  for (int i = 0; i < 4; i++) ((uint8_t *)page.mutableBytes)[22 + i] = (crc >> (8 * i)) & 0xff;
  [_packets removeAllObjects];
  _segments = 0;
  return [_file writeData:page error:nil];
}

@end

@implementation KeyconVoiceNote

+ (NSURL *)voiceNoteFrom:(NSURL *)source
{
  NSURL *target = [source.URLByDeletingPathExtension URLByAppendingPathExtension:@"ogg"];
  if ([target isEqual:source]) return source;
  [NSFileManager.defaultManager createFileAtPath:target.path contents:nil attributes:nil];
  NSFileHandle *file = [NSFileHandle fileHandleForWritingToURL:target error:nil];
  BOOL done = NO;
  // O AVFoundation avisa alguns formatos estranhos com exceção, e ela fecharia o teclado
  @try {
    done = file && [self convert:source to:file];
  } @catch (NSException *exception) {
    done = NO;
  }
  [file closeAndReturnError:nil];
  if (done) return target;
  [NSFileManager.defaultManager removeItemAtURL:target error:nil];
  return nil;
}

+ (BOOL)convert:(NSURL *)source to:(NSFileHandle *)file
{
  AVAudioFile *input = [[AVAudioFile alloc] initForReading:source error:nil];
  if (!input || input.length <= 0) return NO;
  AudioStreamBasicDescription opus = {.mSampleRate = kRate, .mFormatID = kAudioFormatOpus, .mFramesPerPacket = kPacketFrames, .mChannelsPerFrame = 1};
  AVAudioFormat *output = [[AVAudioFormat alloc] initWithStreamDescription:&opus];
  AVAudioConverter *converter = output ? [[AVAudioConverter alloc] initFromFormat:input.processingFormat toFormat:output] : nil;
  if (!converter) return NO;
  converter.downmix = YES;
  converter.bitRate = kBitRate;

  AVAudioPCMBuffer *pcm = [[AVAudioPCMBuffer alloc] initWithPCMFormat:input.processingFormat frameCapacity:8192];
  AVAudioCompressedBuffer *packets = [[AVAudioCompressedBuffer alloc] initWithFormat:output packetCapacity:16 maximumPacketSize:converter.maximumOutputPacketSize];
  uint64_t total = (uint64_t)llround(input.length * kRate / input.processingFormat.sampleRate);
  KeyconOggWriter *writer = [[KeyconOggWriter alloc] initWithFile:file];
  __block BOOL broken = NO;
  uint64_t frames = 0;
  uint32_t skip = 0;
  BOOL started = NO;

  for (BOOL more = YES; more;) {
    @autoreleasepool {
      packets.byteLength = 0;
      packets.packetCount = 0;
      AVAudioConverterOutputStatus status =
          [converter convertToBuffer:packets error:nil withInputFromBlock:^AVAudioBuffer *(AVAudioPacketCount count, AVAudioConverterInputStatus *state) {
            if (input.framePosition >= input.length) {
              *state = AVAudioConverterInputStatus_EndOfStream;
              return nil;
            }
            if (![input readIntoBuffer:pcm error:nil] || pcm.frameLength == 0) {
              broken = YES;
              *state = AVAudioConverterInputStatus_EndOfStream;
              return nil;
            }
            *state = AVAudioConverterInputStatus_HaveData;
            return pcm;
          }];
      if (broken || status == AVAudioConverterOutputStatus_Error) return NO;
      if (!started) {
        started = YES;
        // Quanto o codificador põe antes do som: quem toca pula isso
        skip = converter.primeInfo.leadingFrames;
        NSMutableData *head = [NSMutableData dataWithBytes:"OpusHead" length:8];
        KeyconPutLE(head, 1, 1);
        KeyconPutLE(head, 1, 1);
        KeyconPutLE(head, skip, 2);
        KeyconPutLE(head, (uint64_t)kRate, 4);
        KeyconPutLE(head, 0, 3);
        NSMutableData *tags = [NSMutableData dataWithBytes:"OpusTags" length:8];
        KeyconPutLE(tags, 6, 4);
        [tags appendBytes:"KEYCON" length:6];
        KeyconPutLE(tags, 0, 4);
        if (![writer add:head granule:0] || ![writer flush:NO] || ![writer add:tags granule:0] || ![writer flush:NO]) return NO;
      }
      for (AVAudioPacketCount i = 0; i < packets.packetCount; i++) {
        AudioStreamPacketDescription d = packets.packetDescriptions[i];
        frames += kPacketFrames;
        // O último pacote é completado com silêncio: o fim de verdade é o do original
        NSData *packet = [NSData dataWithBytes:(const uint8_t *)packets.data + d.mStartOffset length:d.mDataByteSize];
        if (![writer add:packet granule:MIN(frames, total + skip)]) return NO;
      }
      more = status == AVAudioConverterOutputStatus_HaveData;
    }
  }
  return frames > 0 && [writer flush:YES];
}

@end
