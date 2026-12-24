/**
 * Vídeos prontos para o teclado do iPhone colar na conversa (ios/Shared/KeyconSmartVideo.m).
 *
 * O teclado só consegue pôr um vídeo na conversa pela área de transferência, e com vídeo
 * grande isso falha. O módulo nativo guarda no App Group uma segunda versão (MP4, H.264 +
 * AAC) que cabe no limite; o original do Locker continua como está. No APP:
 *   - vídeo sendo enviado: prepara ENQUANTO ele sobe, com o arquivo que já está no iPhone
 *     (`prepareWhileUploading`, aqui);
 *   - vídeos que já estavam no Locker: aos poucos (videoWarmup.ts).
 * O que não estiver pronto, o próprio teclado prepara na hora do envio.
 *
 * Android e web: sem o módulo, nada acontece.
 */
import { NativeModules, Platform } from 'react-native';
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';
import { KeyboardBridge } from './KeyboardBridge';

/** Como o vídeo é copiado: automático, na memória ou por arquivo (para comparar nos testes). */
export type VideoCopyMode = 'auto' | 'data' | 'file';

export interface SmartVideoConfig {
  limitMB: number;
  defaultLimitMB: number;
  copyMode: VideoCopyMode;
}

interface PreparedVideo {
  size: number;
  optimized: boolean;
  /** Longo demais: passou do limite mesmo na menor qualidade aceitável. */
  overLimit: boolean;
}

/**
 * Um passo anotado para os testes: vídeo preparado (no app ou no teclado), copiado, entregue
 * (served: o iPhone pediu o arquivo ao teclado), o teclado fechado no meio (closed) ou a conversão
 * que o iPhone não deixou o teclado fazer (refused).
 */
export interface VideoReportEntry {
  at: number;
  step: 'app' | 'keyboard' | 'copy' | 'served' | 'closed' | 'refused';
  source?: VideoFacts;
  result?: VideoFacts;
  limitMB?: number;
  /** Quanto levou; em served, quantos segundos depois da cópia. */
  seconds?: number;
  attempts?: number;
  /** Menor memória livre do teclado durante a conversão, e a maior queda de um quadro para o outro. */
  minFreeMB?: number;
  maxDropMB?: number;
  error?: number;
  /** O erro do iPhone por trás (domínio e código). */
  cause?: string;
  mode?: VideoCopyMode;
  count?: number;
  size?: number;
  freeMB?: number;
  ok?: boolean;
  /** closed: a resolução que o teclado tentava (0 = já não importa). */
  side?: number;
}

export interface VideoFacts {
  size: number;
  duration: number;
  width?: number;
  height?: number;
  fps?: number;
  videoBitrate?: number;
  videoCodec?: string;
  audioCodec?: string;
}

export interface VideoReport {
  device: string;
  system: string;
  entries: VideoReportEntry[];
}

/**
 * busy = preparando agora; wanted = o teclado tentou e não teve memória (a pessoa espera por
 * ele); reduced = o teclado fez numa qualidade menor do que caberia; missing = ainda não tem.
 */
export type VideoState = 'ready' | 'busy' | 'wanted' | 'reduced' | 'missing';

/** interrupted = parou no meio (o app saiu da frente, ou outro vídeo tinha pressa); null = não dá agora. */
type PrepareResult = PreparedVideo | { interrupted: true } | null;

interface SmartVideoNative {
  getConfig(): Promise<SmartVideoConfig>;
  setConfig(limitMB: number, copyMode: VideoCopyMode): Promise<boolean>;
  prepareLocal(uri: string, remoteUrl: string): Promise<PrepareResult>;
  adopt(pendingUrl: string, remoteUrl: string): Promise<boolean>;
  /** urgent = a pessoa espera por este: passa na frente, em qualquer internet. Erros: E_VIDEO, E_SPACE, E_HTTP. */
  prepareRemote(remoteUrl: string, size: number, urgent: boolean): Promise<PrepareResult>;
  /** O vídeo que está sendo preparado agora (progress: 0 a 1). */
  getProgress(): Promise<{ phase: 'download' | 'optimize'; progress: number }>;
  states(remoteUrls: string[]): Promise<VideoState[]>;
  cacheInfo(): Promise<{ files: number; bytes: number }>;
  clearCache(): Promise<boolean>;
  getReport(): Promise<VideoReport>;
}

/** Só no app do iPhone (o teclado usa o módulo direto pelo código nativo). */
export const SmartVideo: SmartVideoNative | null =
  Platform.OS === 'ios' && !KeyboardBridge.isIosKeyboard ? (NativeModules.KeyconSmartVideo ?? null) : null;

let uploadId = 0;
/** Vídeos subindo agora: a preparação dos antigos espera (videoWarmup.ts). */
let uploading = 0;
const onIdle = new Set<() => void>();
/** Vídeos que acabaram de subir: a versão deles está a caminho, então não precisa baixar de novo. */
const adopting = new Set<string>();

export const isVideoUploading = (): boolean => uploading > 0;
export const isVideoOnTheWay = (url: string): boolean => adopting.has(url);
/** Avisa quando não há mais vídeo subindo. */
export function onVideoUploadsDone(fn: () => void): () => void {
  onIdle.add(fn);
  return () => {
    onIdle.delete(fn);
  };
}

/**
 * Prepara a versão do teclado enquanto o vídeo sobe. O link só existe no fim do envio: até
 * lá, a versão fica com um endereço provisório; chame a função devolvida com o resultado
 * (null = o envio falhou ou foi cancelado: a preparação para na hora).
 */
export function prepareWhileUploading(media: LocalMedia): (uploaded: UploadedMedia | null) => void {
  const native = SmartVideo;
  if (!native || !/^video\//i.test(media.mimeType || '')) return () => {};
  const pending = `keycon-upload://${Date.now()}-${++uploadId}/video`;
  uploading++;
  // Falhou: o teclado prepara na hora do envio
  native.prepareLocal(media.uri, pending).catch(() => {});
  let open = true;
  return uploaded => {
    if (!open) return;
    open = false;
    const url = uploaded?.url ?? '';
    if (url) adopting.add(url);
    native
      .adopt(pending, url)
      // Interrompida (a pessoa saiu do app no meio): recomeça com o arquivo, que ainda está no iPhone
      .then(adopted => (adopted || !url ? null : native.prepareLocal(media.uri, url)))
      .catch(() => {})
      .then(() => {
        adopting.delete(url);
        if (--uploading === 0) onIdle.forEach(fn => fn());
      });
  };
}

/** Saiu da conta, ou da equipe da empresa: os vídeos dela saem deste iPhone. */
export function clearVideoCache(): void {
  SmartVideo?.clearCache().catch(() => {});
}
