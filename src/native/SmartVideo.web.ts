/** Na web não há teclado do iPhone: nada a preparar (ver SmartVideo.ts). */
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';

export const SmartVideo = null;

export const isVideoUploading = (): boolean => false;
export const isVideoOnTheWay = (_url: string): boolean => false;
export function onVideoUploadsDone(_fn: () => void): () => void {
  return () => {};
}

export function prepareWhileUploading(_media: LocalMedia): (uploaded: UploadedMedia | null) => void {
  return () => {};
}

export function clearVideoCache(): void {}
