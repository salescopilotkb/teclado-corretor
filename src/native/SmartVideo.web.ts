/** Na web não há teclado do iPhone: nada a preparar (ver SmartVideo.ts). */
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';

export const SmartVideo = null;

export function prepareWhileUploading(_media: LocalMedia): (uploaded: UploadedMedia | null) => void {
  return () => {};
}

export function startVideoWarmup(): () => void {
  return () => {};
}
