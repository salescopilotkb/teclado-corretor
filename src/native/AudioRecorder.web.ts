import { t } from '../i18n';
/**
 * AudioRecorder — versão WEB (site de testes): MediaRecorder do navegador.
 * Mesma API do AudioRecorder.ts. Só grava em M4A (AAC): WebM/Opus, o padrão de
 * vários navegadores, não dá para colar na conversa pelo teclado do iPhone, então
 * nem começa a gravar (src/files/sendable.ts).
 */
import type { LocalMedia } from '../services/mediaUpload';

export class RecorderError extends Error {}

const g = globalThis as { navigator?: any; MediaRecorder?: any };

export const canRecord = !!g.navigator?.mediaDevices?.getUserMedia && !!g.MediaRecorder;

/** Formatos de gravação que dão para enviar pelo teclado (M4A com AAC). */
const SENDABLE_TYPES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4'];

/** O primeiro que o navegador grava (Safari e Chrome novos); null = nenhum. */
function sendableType(): string | null {
  const supported = (type: string) => {
    try {
      return !!g.MediaRecorder?.isTypeSupported?.(type);
    } catch {
      return false;
    }
  };
  // "audio/mp4" sozinho só no Safari, que grava em AAC (no Chrome pode vir com Opus dentro)
  if (supported(SENDABLE_TYPES[0])) return SENDABLE_TYPES[0];
  const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(g.navigator?.userAgent ?? '');
  return safari && supported(SENDABLE_TYPES[1]) ? SENDABLE_TYPES[1] : null;
}

let recorder: any = null;
let chunks: Blob[] = [];
let startedAt = 0;

/** Mesma assinatura do AudioRecorder.ts (no navegador o pedido do microfone é do próprio navegador). */
export async function startRecording(_options: { fromKeyboard?: boolean } = {}): Promise<void> {
  if (!canRecord) throw new RecorderError(t('Este navegador não grava áudio.'));
  const type = sendableType();
  if (!type) {
    throw new RecorderError(t('Este navegador grava áudio num formato que não dá para enviar pelo teclado. Grave pelo app KEYCON no celular.'));
  }
  let stream: any;
  try {
    stream = await g.navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    throw new RecorderError(t('Sem permissão para usar o microfone.'));
  }
  chunks = [];
  recorder = new g.MediaRecorder(stream, { mimeType: type });
  recorder.ondataavailable = (e: { data: Blob }) => e.data.size && chunks.push(e.data);
  recorder.start();
  startedAt = Date.now();
}

export function stopRecording(): Promise<LocalMedia> {
  return new Promise((resolve, reject) => {
    if (!recorder) {
      reject(new RecorderError(t('Nenhuma gravação em andamento.')));
      return;
    }
    const current = recorder;
    current.onstop = () => {
      current.stream.getTracks().forEach((t: { stop(): void }) => t.stop());
      recorder = null;
      const type = (current.mimeType as string) || 'audio/mp4';
      // (os tipos do React Native pedem lastModified; o navegador não)
      const file = new Blob(chunks, { type } as unknown as BlobOptions);
      const ext = 'm4a';
      resolve({
        uri: URL.createObjectURL(file),
        name: `audio-${Date.now()}.${ext}`,
        mimeType: type.split(';')[0],
        size: file.size,
        durationMs: Date.now() - startedAt,
        file,
      });
    };
    current.stop();
  });
}

export async function cancelRecording(): Promise<void> {
  if (!recorder) return;
  const current = recorder;
  recorder = null;
  current.onstop = () => current.stream.getTracks().forEach((t: { stop(): void }) => t.stop());
  current.stop();
}
