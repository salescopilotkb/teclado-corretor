/**
 * Escolher ou capturar mídia no app: fotos e vídeos (câmera ou galeria) e
 * arquivos de áudio. Devolve o arquivo local pronto para o uploadMedia.
 *
 * A câmera é a do próprio celular (sem pedir a permissão de câmera ao KEYCON).
 * Na galeria, o Android 13+ usa o seletor de fotos do sistema, sem pedir
 * acesso a todas as fotos.
 */
import { t } from '../i18n';
import DocumentPicker from 'react-native-document-picker';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import type { Asset, ImagePickerResponse } from 'react-native-image-picker';
import type { LocalMedia, PickBatch } from '../services/mediaUpload';
import { lockerSizeError, MAX_PICK_BYTES } from '../files/limits';
import { getPlan } from '../plans/plan';
import { FileChunk } from './FileChunk';

export type MediaKind = 'image' | 'video';

export class PickError extends Error {}

/** No máximo quantos arquivos por vez no Locker (o envio é um depois do outro). */
export const MAX_BATCH = 30;

/** Fotos saem em JPEG, no máximo 2048 px: leves para enviar e o WhatsApp aceita direto. */
const PHOTO_OPTIONS = { mediaType: 'photo', quality: 0.8, maxWidth: 2048, maxHeight: 2048 } as const;
/** Vídeos sem limite de duração nem de tamanho (o Locker manda os grandes em partes). */
const VIDEO_OPTIONS = { mediaType: 'video', videoQuality: 'high', formatAsMp4: true } as const;

function toLocal(asset: Asset, kind: MediaKind): LocalMedia {
  if (!asset.uri) throw new PickError(t('O arquivo escolhido não pôde ser lido.'));
  const fallbackType = kind === 'image' ? 'image/jpeg' : 'video/mp4';
  return {
    uri: asset.uri,
    name: asset.fileName ?? `${kind === 'image' ? 'foto' : 'video'}-${Date.now()}`,
    mimeType: asset.type ?? fallbackType,
    size: asset.fileSize,
    // O picker informa a duração do vídeo em segundos
    durationMs: asset.duration ? asset.duration * 1000 : undefined,
  };
}

function handle(response: ImagePickerResponse, kind: MediaKind): LocalMedia | null {
  if (response.didCancel) return null;
  if (response.errorCode === 'camera_unavailable') throw new PickError(t('Este aparelho não tem câmera disponível.'));
  if (response.errorCode === 'permission') throw new PickError(t('Sem permissão para usar a câmera ou as fotos.'));
  if (response.errorCode) throw new PickError(response.errorMessage || t('Não foi possível abrir a câmera ou a galeria.'));
  const asset = response.assets?.[0];
  if (!asset) return null;
  const media = toLocal(asset, kind);
  // Sem limite por arquivo (só o limite do plano, se houver; ver files/limits.ts)
  if (media.size && media.size > MAX_PICK_BYTES) {
    throw new PickError(lockerSizeError(media.mimeType, media.size, getPlan().limits) ?? t('O arquivo é grande demais. Escolha um menor ou mande o link.'));
  }
  return media;
}

/** Galeria (fotos ou vídeos). null = a pessoa cancelou. */
export async function pickFromGallery(kind: MediaKind): Promise<LocalMedia | null> {
  const response = await launchImageLibrary({ ...(kind === 'image' ? PHOTO_OPTIONS : VIDEO_OPTIONS), selectionLimit: 1 });
  return handle(response, kind);
}

/** Galeria com fotos e vídeos juntos (seção Arquivos). null = cancelou. */
export async function pickPhotoOrVideo(): Promise<LocalMedia | null> {
  const response = await launchImageLibrary({
    ...PHOTO_OPTIONS,
    mediaType: 'mixed',
    videoQuality: 'high',
    formatAsMp4: true,
    selectionLimit: 1,
  });
  const type = response.assets?.[0]?.type ?? '';
  return handle(response, type.startsWith('video/') ? 'video' : 'image');
}

/** Galeria com fotos e vídeos juntos, VÁRIOS de uma vez (Locker). null = cancelou. */
export async function pickPhotosOrVideos(): Promise<PickBatch | null> {
  const response = await launchImageLibrary({
    ...PHOTO_OPTIONS,
    mediaType: 'mixed',
    videoQuality: 'high',
    formatAsMp4: true,
    selectionLimit: MAX_BATCH,
  });
  if (response.didCancel) return null;
  if (response.errorCode) return { files: [], problem: handleError(response) };
  const files: LocalMedia[] = [];
  let problem: string | undefined;
  for (const asset of response.assets ?? []) {
    try {
      const one = handle({ assets: [asset] }, (asset.type ?? '').startsWith('video/') ? 'video' : 'image');
      if (one) files.push(one);
    } catch (e) {
      problem ??= e instanceof Error ? e.message : t('O arquivo escolhido não pôde ser lido.');
    }
  }
  return files.length || problem ? { files, problem } : null;
}

function handleError(response: ImagePickerResponse): string {
  try {
    handle(response, 'image');
  } catch (e) {
    if (e instanceof Error) return e.message;
  }
  return t('Não foi possível abrir a câmera ou a galeria.');
}

/** Câmera do celular: tira a foto ou grava o vídeo. null = cancelou. */
export async function captureWithCamera(kind: MediaKind): Promise<LocalMedia | null> {
  const response = await launchCamera({ ...(kind === 'image' ? PHOTO_OPTIONS : VIDEO_OPTIONS), saveToPhotos: false });
  return handle(response, kind);
}

/** Arquivo de áudio do celular (mp3, m4a, ogg, wav...). null = cancelou. */
export async function pickAudioFile(): Promise<LocalMedia | null> {
  try {
    // Cópia no cache do app: o link content:// de outro app pode expirar antes do envio
    const file = await DocumentPicker.pickSingle({ type: [DocumentPicker.types.audio], copyTo: 'cachesDirectory' });
    if (file.copyError) throw new PickError(t('Não foi possível ler o arquivo escolhido.'));
    return {
      uri: file.fileCopyUri ?? file.uri,
      name: file.name ?? `audio-${Date.now()}`,
      mimeType: file.type ?? 'audio/mpeg',
      size: file.size ?? undefined,
    };
  } catch (e) {
    if (DocumentPicker.isCancel(e)) return null;
    if (e instanceof PickError) throw e;
    throw new PickError(t('Não foi possível abrir os arquivos do celular.'));
  }
}

/** Foto guardada nos arquivos do celular (Arquivos, Drive, iCloud...). null = cancelou. */
export async function pickImageFile(): Promise<LocalMedia | null> {
  try {
    const file = await DocumentPicker.pickSingle({ type: [DocumentPicker.types.images], copyTo: 'cachesDirectory' });
    if (file.copyError) throw new PickError(t('Não foi possível ler o arquivo escolhido.'));
    const uri = file.fileCopyUri ?? file.uri;
    const name = file.name ?? `foto-${Date.now()}`;
    // iPhone: HEIC e outros viram JPEG, que qualquer celular mostra (a galeria já entrega em JPEG)
    if (!/^image\/(jpe?g|png|gif)$/i.test(file.type ?? '') && FileChunk?.toJpeg) {
      const jpeg = await FileChunk.toJpeg(uri);
      return { uri: jpeg, name: `${name.replace(/\.[a-z0-9]+$/i, '')}.jpg`, mimeType: 'image/jpeg' };
    }
    return { uri, name, mimeType: file.type ?? 'image/jpeg', size: file.size ?? undefined };
  } catch (e) {
    if (DocumentPicker.isCancel(e)) return null;
    if (e instanceof PickError) throw e;
    throw new PickError(t('Não foi possível abrir os arquivos do celular.'));
  }
}

/** Documentos do celular: PDF, Word, Excel, PowerPoint, TXT, CSV e outros. null = cancelou. */
export async function pickDocument(): Promise<LocalMedia | null> {
  try {
    const file = await DocumentPicker.pickSingle({
      // Qualquer tipo de arquivo (do celular, do Google Drive, do iCloud e de outros apps de arquivos)
      type: [DocumentPicker.types.allFiles],
      copyTo: 'cachesDirectory',
    });
    if (file.copyError) throw new PickError(t('Não foi possível ler o arquivo escolhido.'));
    const mimeType = file.type || mimeFromName(file.name) || 'application/octet-stream';
    const media: LocalMedia = {
      uri: file.fileCopyUri ?? file.uri,
      name: file.name ?? `documento-${Date.now()}`,
      mimeType,
      size: file.size ?? undefined,
    };
    const tooBig = media.size ? lockerSizeError(mimeType, media.size, getPlan().limits) : null;
    if (tooBig) throw new PickError(tooBig);
    return media;
  } catch (e) {
    if (DocumentPicker.isCancel(e)) return null;
    if (e instanceof PickError) throw e;
    throw new PickError(t('Não foi possível abrir os arquivos do celular.'));
  }
}

/** Documentos do celular, VÁRIOS de uma vez (Locker). null = cancelou. */
export async function pickDocuments(): Promise<PickBatch | null> {
  try {
    const picked = await DocumentPicker.pick({
      type: [DocumentPicker.types.allFiles],
      allowMultiSelection: true,
      copyTo: 'cachesDirectory',
    });
    const files: LocalMedia[] = [];
    let problem: string | undefined;
    for (const file of picked.slice(0, MAX_BATCH)) {
      const mimeType = file.type || mimeFromName(file.name) || 'application/octet-stream';
      const tooBig = file.size ? lockerSizeError(mimeType, file.size, getPlan().limits) : null;
      if (file.copyError || tooBig) {
        problem ??= tooBig ?? t('Não foi possível ler o arquivo escolhido.');
        continue;
      }
      files.push({
        uri: file.fileCopyUri ?? file.uri,
        name: file.name ?? `documento-${Date.now()}`,
        mimeType,
        size: file.size ?? undefined,
      });
    }
    return { files, problem };
  } catch (e) {
    if (DocumentPicker.isCancel(e)) return null;
    throw new PickError(t('Não foi possível abrir os arquivos do celular.'));
  }
}

/** Tipo pela extensão, quando o sistema não informa (comum em .docx e .txt). */
function mimeFromName(name: string | null): string | undefined {
  const ext = /\.([a-z0-9]{2,5})$/i.exec(name ?? '')?.[1]?.toLowerCase();
  return ext ? DOC_TYPES[ext] : undefined;
}

const DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  csv: 'text/csv',
  rtf: 'application/rtf',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
};

/** A câmera existe nesta plataforma (na web de testes, não). */
export const canUseCamera = true;
