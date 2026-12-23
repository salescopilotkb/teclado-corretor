/** Na web não há teclado do iPhone: nada a preparar (ver SmartVideo.ts). */
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';

export type VideoCopyMode = 'auto' | 'data' | 'file';

export const SmartVideo = null;

export function prepareUploadedVideo(_media: LocalMedia, _uploaded: UploadedMedia): void {}

export function startVideoWarmup(): () => void {
  return () => {};
}
