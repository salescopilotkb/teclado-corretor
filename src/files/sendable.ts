/**
 * Formatos que o KEYCON aceita: só os que dão para enviar pelo teclado em qualquer
 * celular. No iPhone o teclado copia o arquivo e a pessoa cola na conversa, e o
 * "Colar" só aparece quando o app da conversa aceita o formato. Um arquivo em
 * formato que nenhum app cola (vídeo WebM ou MKV, áudio Ogg, Opus, WebM ou AMR,
 * imagem SVG...) nunca entra: é recusado ao enviar para a nuvem, no app, no
 * teclado e no Locker web (e a função "locker" recusa também, no servidor).
 *
 * Fotos de qualquer formato que o iPhone abre entram (HEIC, WebP, AVIF...): o
 * teclado manda em JPEG.
 */
import { t } from '../i18n';

/** Vídeo: MP4, MOV, M4V e 3GP. */
const VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/3gpp', 'video/3gpp2']);
const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', '3gp', '3g2']);

/** Áudio: M4A (AAC), AAC, MP3 e WAV. */
const AUDIO_MIME = new Set(['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/x-aac', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave']);
const AUDIO_EXT = new Set(['m4a', 'aac', 'mp3', 'wav']);

/** Imagem: o que o iPhone abre (vai em JPEG quando não for JPG, PNG ou GIF). */
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'heic', 'heif', 'webp', 'avif', 'bmp', 'tif', 'tiff']);
const IMAGE_BLOCKED = new Set(['image/svg+xml']);

/** Documentos que os apps de conversa e de e-mail recebem colados. */
const DOC_EXT = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'rtf', 'pages', 'numbers', 'key', 'odt', 'ods', 'odp']);
const DOC_MIME = /^(application\/pdf|text\/(plain|csv|rtf)|application\/(msword|rtf|vnd\.ms-|vnd\.openxmlformats-officedocument\.|vnd\.oasis\.opendocument\.|vnd\.apple\.))/;

const extOf = (name?: string) => /\.([a-z0-9]{1,8})$/i.exec(name ?? '')?.[1]?.toLowerCase() ?? '';

/**
 * null = pode enviar. Senão, a mensagem de por que não (pronta para mostrar).
 * `mime` e `name` do arquivo (um dos dois basta).
 */
export function unsendableReason(mime?: string | null, name?: string | null): string | null {
  const m = (mime ?? '').toLowerCase().split(';')[0].trim();
  const ext = extOf(name ?? undefined);
  const generic = !m || m === 'application/octet-stream' || m === 'binary/octet-stream';

  let ok: boolean;
  if (!generic && m.startsWith('image/')) ok = !IMAGE_BLOCKED.has(m) && ext !== 'svg';
  else if (!generic && m.startsWith('video/')) ok = VIDEO_MIME.has(m);
  else if (!generic && m.startsWith('audio/')) ok = AUDIO_MIME.has(m);
  else if (!generic) ok = DOC_MIME.test(m) || DOC_EXT.has(ext);
  // Sem tipo: vale a extensão
  else ok = IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext) || AUDIO_EXT.has(ext) || DOC_EXT.has(ext);
  if (ok) return null;

  const format = (ext || m.split('/')[1] || '').replace(/^x-/, '').toUpperCase();
  return format
    ? t('O formato {format} não pode ser enviado pelo teclado (não dá para colar na conversa). Use foto (JPG, PNG), vídeo (MP4, MOV), áudio (M4A, MP3) ou PDF.', { format })
    : t('Este formato não pode ser enviado pelo teclado (não dá para colar na conversa). Use foto (JPG, PNG), vídeo (MP4, MOV), áudio (M4A, MP3) ou PDF.');
}
