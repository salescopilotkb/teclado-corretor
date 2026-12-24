// Experimento: quanta memória do processo cada jeito de converter usa.
//   memoria <atual|enxuto|servico:<preset>> <entrada> <saida> <lado> <limite MB>
#import <AVFoundation/AVFoundation.h>
#import <Foundation/Foundation.h>
#import <mach/mach.h>
#import "KeyconVideoEncoder.h"

extern int KSVMaisQuadros(void);
@interface KeyconVideoEncoder (Medida)
+ (AVAssetReaderVideoCompositionOutput *)videoOutputFor:(AVAssetTrack *)track asset:(AVAsset *)asset plan:(KeyconVideoPlan)plan;
@end

static task_vm_info_data_t vm(void) {
  task_vm_info_data_t info; mach_msg_type_number_t count = TASK_VM_INFO_COUNT;
  memset(&info, 0, sizeof(info));
  task_info(mach_task_self(), TASK_VM_INFO, (task_info_t)&info, &count);
  return info;
}

int main(int argc, char **argv) {
  @autoreleasepool {
    setvbuf(stdout, NULL, _IOLBF, 0);
    NSString *way = @(argv[1]);
    NSURL *in = [NSURL fileURLWithPath:@(argv[2])], *out = [NSURL fileURLWithPath:@(argv[3])];
    double side = atof(argv[4]), limitMB = atof(argv[5]);
    NSDictionary *src = [KeyconVideoEncoder analyze:in];
    __block double top = 0; double before = vm().phys_footprint / 1048576.0;
    __block BOOL over = NO;
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      while (!over) { top = MAX(top, vm().phys_footprint / 1048576.0); usleep(3000); }
    });
    NSDate *start = [NSDate date];
    KeyconVideoRun *run = [KeyconVideoRun new];
    long long limit = (long long)(limitMB * 1048576);
    KeyconVideoPlan plan = [KeyconVideoEncoder planFor:src target:limit ceiling:DBL_MAX maxShort:side];
    __block int steps = 0;
    KeyconVideoFrame frame = ^NSError *(double f) { steps++; return nil; };
    NSError *error;
    if ([way hasPrefix:@"composto:"]) {
      // O serviço do iPhone, com o tamanho, os quadros e as cores escolhidos por nós
      AVURLAsset *asset = [AVURLAsset URLAssetWithURL:in options:nil];
      AVAssetTrack *track = [asset tracksWithMediaType:AVMediaTypeVideo].firstObject;
      AVAssetExportSession *export = [AVAssetExportSession exportSessionWithAsset:asset presetName:[way substringFromIndex:9]];
      export.videoComposition = [KeyconVideoEncoder videoOutputFor:track asset:asset plan:plan].videoComposition;
      export.outputURL = out; export.outputFileType = AVFileTypeMPEG4; export.shouldOptimizeForNetworkUse = YES;
      if (limit > 0) export.fileLengthLimit = limit;
      dispatch_semaphore_t sem = dispatch_semaphore_create(0);
      [export exportAsynchronouslyWithCompletionHandler:^{ dispatch_semaphore_signal(sem); }];
      dispatch_semaphore_wait(sem, DISPATCH_TIME_FOREVER);
      if (export.status != AVAssetExportSessionStatusCompleted) { NSLog(@"%@", export.error); error = export.error ?: [NSError errorWithDomain:@"x" code:1 userInfo:nil]; }
    } else if ([way hasPrefix:@"servico:"]) {
      NSString *preset = [way substringFromIndex:8];
      error = [KeyconVideoEncoder exportFile:in to:out preset:preset limit:limit run:run onFrame:frame];
    } else {
      error = [KeyconVideoEncoder encode:in to:out plan:plan duration:[src[@"duration"] doubleValue]
                                    lean:[way isEqualToString:@"enxuto"] run:run onFrame:frame];
    }
    double secs = -[start timeIntervalSinceNow];
    over = YES; usleep(20000);
    NSDictionary *r = error ? nil : [KeyconVideoEncoder analyze:out];
    printf("R|%s|%s|%.0f|%.0f MB|%.1f s|%.0f -> %.0f MB (+%.0f)|quadros vivos %d|%s|%.2f MB %sx%s %.1f fps %.1f s (de %.1f s) som=%s %.0f kbps%s\n",
           way.UTF8String, in.lastPathComponent.UTF8String, side, limitMB, secs, before, top, top - before, KSVMaisQuadros(),
           error ? [NSString stringWithFormat:@"ERRO %ld %@", (long)error.code, KeyconVideoCauseOf(error)].UTF8String : "ok",
           [r[@"size"] doubleValue] / 1048576, [r[@"width"] description].UTF8String ?: "?", [r[@"height"] description].UTF8String ?: "?",
           [r[@"fps"] doubleValue], [r[@"duration"] doubleValue], [src[@"duration"] doubleValue], [r[@"hasAudio"] description].UTF8String ?: "?",
           [r[@"videoBitrate"] doubleValue] / 1000, r && ![KeyconVideoEncoder isIntact:r source:src] ? "  <<< NÃO ESTÁ INTEIRO" : "");
    return error ? 1 : 0;
  }
}
