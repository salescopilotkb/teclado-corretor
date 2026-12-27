import { t } from '../i18n';
/**
 * Envio de fotos, vídeos e áudios para o Storage do Supabase (bucket "media").
 *
 * Cada usuário grava só na própria pasta (media/<id do usuário>/...), como
 * manda a regra do supabase/schema.sql. O bucket é público para leitura: o
 * link do arquivo é o que o teclado baixa e entrega na conversa.
 *
 * O envio usa XMLHttpRequest (e não o cliente do Supabase) para ter o
 * progresso e mandar o arquivo direto do disco, sem carregar tudo na memória.
 */
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/supabase';
import { supabase } from './supabase';
import { readSession, renewSession, reportSessionLost } from './session';
import { DEMO_MODE } from '../config/demo';
import { deleteDemoMedia, DEMO_MEDIA_PREFIX, saveDemoMedia } from './demoMedia';

/**
 * Limite do Storage do Supabase, usado só quando o R2 não responde. No R2 (o normal)
 * fotos, áudios e vídeos não têm esse limite.
 */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const BUCKET = 'media';

/** Arquivo escolhido ou gravado no aparelho. */
export interface LocalMedia {
  /** file:// ou content:// (no celular); blob: (na versão web). */
  uri: string;
  name: string;
  mimeType: string;
  size?: number;
  durationMs?: number;
  /** Só na versão web: o próprio arquivo. */
  file?: Blob;
}

/**
 * Vários arquivos escolhidos de uma vez. `problem` = alguns ficaram de fora
 * (grande demais, não deu para ler, passou do limite do plano...).
 */
export interface PickBatch {
  files: LocalMedia[];
  problem?: string;
}

export interface UploadedMedia {
  url: string;
  storagePath: string;
  /** Locker (R2): o link é temporário e vale até aqui (ms). */
  expiresAt?: number;
  mime?: string;
  size?: number;
}

export class UploadError extends Error {}

/** Login recusado pelo servidor: avisa o app (que oferece entrar de novo) e devolve a mensagem. */
export function sessionLostError(): UploadError {
  reportSessionLost();
  return new UploadError(t('Sessão expirada. Entre na conta de novo para enviar arquivos.'));
}

/** Confere o login antes de enviar. Sem internet para renovar não é "sessão expirada". */
async function requireSession() {
  const current = await readSession();
  if (current.state === 'ok') return current.session;
  if (current.state === 'offline') throw new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.'));
  throw sessionLostError();
}

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
  'video/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/aac': 'aac',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/webm': 'webm',
  'audio/amr': 'amr',
};

function extensionFor(media: LocalMedia): string {
  const fromType = EXTENSION_BY_TYPE[media.mimeType.toLowerCase()];
  if (fromType) return fromType;
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(media.name)?.[1];
  return (fromName ?? 'bin').toLowerCase();
}

/** Nome aleatório: o link é público, então não dá para adivinhar outros arquivos. */
function randomName(): string {
  const rand = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${Date.now().toString(36)}-${rand}`;
}

/** O arquivo foi enviado pelo app (está na nossa nuvem), e não um link que a pessoa colou? */
export function isCloudUrl(url: string): boolean {
  return url.startsWith(`${SUPABASE_URL}/`);
}

export function publicUrl(storagePath: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}

/**
 * Envia o arquivo e devolve o link público. `onProgress` recebe de 0 a 1.
 * Erros chegam como UploadError com mensagem pronta para o usuário.
 */
export async function uploadMedia(media: LocalMedia, onProgress?: (fraction: number) => void): Promise<UploadedMedia> {
  if (DEMO_MODE) {
    // Demonstração (versão web): o arquivo fica guardado neste navegador, nada vai ao servidor
    const storagePath = media.file ? await saveDemoMedia(media.file) : '';
    onProgress?.(1);
    return { url: media.uri, storagePath };
  }
  // Fotos, áudios e vídeos: Cloudflare R2, como o Locker (sem o limite de 50 MB do
  // Storage do Supabase; vale o do plano e o de 5 GB por arquivo)
  const fromR2 = await uploadImageToR2(media, onProgress);
  if (fromR2) return fromR2;
  // R2 fora do ar: o Storage do Supabase, que só aceita até 50 MB
  if (!media.mimeType?.startsWith('image/') && media.size && media.size > MAX_UPLOAD_BYTES) {
    throw new UploadError(t('O arquivo passa de 50 MB. Escolha um menor ou mande o link.'));
  }
  const session = await requireSession();

  const storagePath = `${session.user.id}/${randomName()}.${extensionFor(media)}`;
  const body = new FormData();
  if (media.file) {
    // Web: Blob com nome de arquivo (assinatura de 3 argumentos do navegador)
    (body as unknown as { append(name: string, value: Blob, fileName: string): void }).append('file', media.file, media.name);
  } else {
    // React Native: o arquivo vai direto do disco
    body.append('file', { uri: media.uri, name: media.name, type: media.mimeType } as unknown as Blob);
  }

  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${storagePath}`);
    xhr.setRequestHeader('Authorization', `Bearer ${session.access_token}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.upload.onprogress = e => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
        return;
      }
      reject(new UploadError(uploadErrorMessage(xhr.status, xhr.responseText)));
    };
    xhr.onerror = () => reject(new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.')));
    xhr.ontimeout = () => reject(new UploadError(t('O envio demorou demais. Tente de novo com uma conexão melhor.')));
    xhr.timeout = 10 * 60 * 1000;
    xhr.send(body);
  });

  return { url: publicUrl(storagePath), storagePath };
}

function uploadErrorMessage(status: number, response: string): string {
  const text = response.toLowerCase();
  if (status === 413 || text.includes('payload too large') || text.includes('exceeded the maximum')) {
    return t('O arquivo é maior do que o servidor aceita. Escolha um menor ou mande o link.');
  }
  if (text.includes('bucket not found')) {
    return t('O armazenamento de arquivos ainda não foi criado. Rode o arquivo supabase/schema.sql no Supabase.');
  }
  if (status === 401 || status === 403) return t('Sem permissão para enviar. Entre na conta de novo.');
  return t('Não foi possível enviar o arquivo (erro {status}).', { status });
}

/**
 * Apaga um arquivo enviado pelo app (links externos ficam como estão): do Locker
 * no Cloudflare R2 ("r2:<caminho>", pela Edge Function "locker") ou do bucket "media".
 */
export async function deleteUploadedMedia(storagePath: string | undefined): Promise<void> {
  if (!storagePath) return;
  // Demonstração: o arquivo estava guardado neste navegador
  if (storagePath.startsWith(DEMO_MEDIA_PREFIX)) return deleteDemoMedia(storagePath);
  try {
    if (storagePath.startsWith(R2_MEDIA_PREFIX)) {
      await supabase.functions.invoke('media', { body: { action: 'delete', keys: [storagePath.slice(R2_MEDIA_PREFIX.length)] } });
      return;
    }
    if (storagePath.startsWith('r2:')) {
      await supabase.functions.invoke('locker', { body: { action: 'delete', keys: [storagePath.slice(3)] } });
      return;
    }
    await supabase.storage.from(BUCKET).remove([storagePath]);
    // Fotos antigas contam no espaço do plano (media_files): tira o registro também
    await supabase.rpc('media_forget', { path: storagePath });
  } catch {
    // Sem internet: o arquivo fica órfão no Storage, sem afetar o app
  }
}

/** Fotos no R2 (função media): storagePath = "r2m:" + chave. O "r2:" é do Locker. */
const R2_MEDIA_PREFIX = 'r2m:';

/**
 * Foto para o Cloudflare R2 pela função media: ela autoriza o envio (link assinado) e
 * devolve o link fixo da foto. null = o R2 não está configurado no servidor (a foto
 * vai para o Storage do Supabase, como antes). Erros chegam como UploadError.
 */
async function uploadImageToR2(media: LocalMedia, onProgress?: (fraction: number) => void): Promise<UploadedMedia | null> {
  await requireSession();
  const blob = media.file ?? (await (await fetch(media.uri)).blob());
  const size = media.size || blob.size;
  const mime = media.mimeType || blob.type || 'application/octet-stream';
  const askUpload = () =>
    supabase.functions.invoke<{ key: string; uploadUrl: string; url: string }>('media', {
      body: { action: 'upload', name: media.name, mime, size },
    });
  const statusOf = (e: unknown) => (e as { context?: { status?: number } } | null)?.context?.status;
  let { data, error } = await askUpload();
  // Login recusado: renova e tenta mais uma vez, sem a pessoa perceber
  if (statusOf(error) === 401) {
    const renewed = await renewSession();
    if (renewed === 'offline') throw new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.'));
    if (renewed === 'lost') throw sessionLostError();
    ({ data, error } = await askUpload());
  }
  if (error || !data?.uploadUrl) {
    const status = statusOf(error);
    // Função ainda não publicada ou R2 sem as chaves: segue pelo Supabase
    if (status === 404 || status === 503) return null;
    if (status === 413) {
      const reply = await (error as { context?: Response } | null)?.context?.json?.().catch(() => null);
      if (reply?.error === 'quota_exceeded') {
        throw new UploadError(t('Seu armazenamento está cheio. Libere espaço ou mude de plano para enviar mais arquivos.'));
      }
      throw new UploadError(t('O arquivo passa de 5 GB.'));
    }
    if (status === 401) throw sessionLostError();
    throw new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.'));
  }
  const { key, uploadUrl, url } = data;
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl);
    xhr.setRequestHeader('Content-Type', mime);
    xhr.upload.onprogress = e => {
      if (e.lengthComputable && e.total > 0) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve();
      } else reject(new UploadError(t('Não foi possível enviar o arquivo (erro {status}).', { status: xhr.status })));
    };
    xhr.onerror = () => reject(new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.')));
    xhr.ontimeout = () => reject(new UploadError(t('O envio demorou demais. Tente de novo com uma conexão melhor.')));
    xhr.timeout = 10 * 60 * 1000;
    xhr.send(blob);
  });
  // Grava o tamanho real (conta no espaço do plano). Sem internet agora: a foto vale igual
  await supabase.functions.invoke('media', { body: { action: 'confirm', key } }).catch(() => {});
  return { url, storagePath: R2_MEDIA_PREFIX + key, mime, size };
}

/** "1:05" a partir de milissegundos. */
export function formatDuration(ms?: number): string {
  if (!ms || ms < 0) return '';
  const total = Math.round(ms / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}
