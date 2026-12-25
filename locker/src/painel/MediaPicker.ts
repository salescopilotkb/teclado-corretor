/** O seletor de arquivos do app no painel: igual ao da web, mais o que foi solto na tela (drop.ts). */
import * as web from '../../../src/native/MediaPicker.web';
import type { LocalMedia } from '../../../src/services/mediaUpload';
import { t } from '../../../src/i18n';
import { takeDropped } from './drop';

export * from '../../../src/native/MediaPicker.web';

export const toMedia = (file: File): LocalMedia => ({
  uri: URL.createObjectURL(file),
  name: file.name,
  mimeType: file.type || 'application/octet-stream',
  size: file.size,
  file,
});

const orDropped =
  (kind: 'image' | 'audio', message: string, pick: () => Promise<LocalMedia | null>) =>
  async (): Promise<LocalMedia | null> => {
    const [file] = takeDropped();
    if (!file) return pick();
    if (!file.type.startsWith(`${kind}/`)) throw new web.PickError(t(message));
    return toMedia(file);
  };

export const pickImageFile = orDropped('image', 'Solte uma foto (JPG, PNG ou WEBP).', web.pickImageFile);
export const pickAudioFile = orDropped('audio', 'Solte um arquivo de áudio (MP3, M4A ou WAV).', web.pickAudioFile);
