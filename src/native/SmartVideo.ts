/**
 * Vídeos prontos para o teclado do iPhone colar na conversa (ios/Shared/KeyconSmartVideo.m).
 *
 * O teclado só consegue pôr um vídeo na conversa pela área de transferência, e com vídeo
 * grande isso falha. O módulo nativo guarda no App Group uma segunda versão (MP4, H.264 +
 * AAC) que cabe no limite; o original do Locker continua como está. Aqui, no APP:
 *   - vídeo sendo enviado: prepara ENQUANTO ele sobe, com o arquivo que já está no iPhone;
 *   - vídeos que já estavam no Locker: aos poucos, só no Wi-Fi e com o app aberto. O que o
 *     teclado tentou e não conseguiu (pouca memória) vai primeiro, em qualquer internet.
 * O que não estiver pronto, o próprio teclado prepara na hora do envio.
 *
 * Android e web: sem o módulo, nada acontece.
 */
import { AppState, NativeModules, Platform } from 'react-native';
import { keyboardView } from '../files/files';
import { onLockerChange } from '../files/locker';
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';
import { Repo } from '../storage/storage';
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

/** Um passo anotado para os testes: vídeo preparado (no app ou no teclado) ou copiado. */
export interface VideoReportEntry {
  at: number;
  step: 'app' | 'keyboard' | 'copy';
  source?: VideoFacts;
  result?: VideoFacts;
  limitMB?: number;
  seconds?: number;
  attempts?: number;
  /** Menor memória livre do teclado durante a conversão. */
  minFreeMB?: number;
  error?: number;
  mode?: VideoCopyMode;
  count?: number;
  size?: number;
  freeMB?: number;
  ok?: boolean;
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

type VideoState = 'ready' | 'busy' | 'wanted' | 'missing';

interface SmartVideoNative {
  getConfig(): Promise<SmartVideoConfig>;
  setConfig(limitMB: number, copyMode: VideoCopyMode): Promise<boolean>;
  prepareLocal(uri: string, remoteUrl: string): Promise<PreparedVideo | null>;
  adopt(pendingUrl: string, remoteUrl: string): Promise<boolean>;
  prepareRemote(remoteUrl: string, size: number, anyNetwork: boolean): Promise<PreparedVideo | null>;
  states(remoteUrls: string[]): Promise<VideoState[]>;
  cacheInfo(): Promise<{ files: number; bytes: number }>;
  clearCache(): Promise<boolean>;
  getReport(): Promise<VideoReport>;
}

/** Só no app do iPhone (o teclado usa o módulo direto pelo código nativo). */
export const SmartVideo: SmartVideoNative | null =
  Platform.OS === 'ios' && !KeyboardBridge.isIosKeyboard ? (NativeModules.KeyconSmartVideo ?? null) : null;

let uploads = 0;
/** Vídeos que acabaram de subir: a versão deles está a caminho, então não precisa baixar de novo. */
const adopting = new Set<string>();

/**
 * Prepara a versão do teclado enquanto o vídeo sobe. O link só existe no fim do envio: até
 * lá, a versão fica com um endereço provisório; chame a função devolvida com o resultado
 * (null = o envio falhou ou foi cancelado).
 */
export function prepareWhileUploading(media: LocalMedia): (uploaded: UploadedMedia | null) => void {
  const native = SmartVideo;
  if (!native || !/^video\//i.test(media.mimeType || '')) return () => {};
  const pending = `keycon-upload://${Date.now()}-${++uploads}/video`;
  // Falhou: o teclado prepara na hora do envio
  native.prepareLocal(media.uri, pending).catch(() => {});
  return uploaded => {
    const url = uploaded?.url ?? '';
    if (url) adopting.add(url);
    native
      .adopt(pending, url)
      // Interrompida (a pessoa saiu do app no meio): recomeça com o arquivo, que ainda está no iPhone
      .then(adopted => (adopted || !url ? null : native.prepareLocal(media.uri, url)))
      .catch(() => {})
      .then(() => adopting.delete(url));
  };
}

/** Espera o Locker sossegar antes de começar (vários avisos seguidos viram um). */
const WARMUP_DELAY_MS = 8000;
const WARMUP_MAX_FILES = 30;
/** Fica abaixo do 1 GB do cache nativo: senão um vídeo novo tiraria outro, que baixaria de novo. */
const WARMUP_BUDGET_MB = 700;
/** Quanto baixa por abertura do app: um Locker cheio de vídeos grandes fica pronto em alguns dias. */
const WARMUP_DOWNLOAD_BYTES = 3 * 1024 * 1024 * 1024;

/** Prepara aos poucos os vídeos do Locker que aparecem no teclado, do mais novo ao mais antigo. */
export function startVideoWarmup(): () => void {
  const native = SmartVideo;
  if (!native) return () => {};
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Links que não deram para ler ou converter: não baixa de novo nesta abertura do app. */
  const failed = new Set<string>();
  let downloaded = 0;

  const run = async () => {
    if (running || stopped || AppState.currentState !== 'active') return;
    running = true;
    try {
      const { limitMB } = await native.getConfig();
      const max = Math.min(WARMUP_MAX_FILES, Math.max(1, Math.floor(WARMUP_BUDGET_MB / limitMB)));
      const videos = keyboardView(Repo.getFiles())
        .files.filter(f => f.type === 'video' && !!f.url)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const states = await native.states(videos.map(v => v.url));
      const wanted = videos.filter((_, i) => states[i] === 'wanted');
      const missing = videos.filter((_, i) => i < max && states[i] === 'missing');
      for (const video of [...wanted, ...missing]) {
        if (stopped || AppState.currentState !== 'active') return;
        const asked = wanted.includes(video);
        const size = video.size ?? 0;
        if (failed.has(video.url) || adopting.has(video.url)) continue;
        if (!asked && downloaded + size > WARMUP_DOWNLOAD_BYTES) continue;
        try {
          // null = sem Wi-Fi, sem internet ou o app foi para o segundo plano: tenta outra hora
          const done = await native.prepareRemote(video.url, size, asked);
          if (!done) return;
          downloaded += size;
        } catch {
          failed.add(video.url);
        }
      }
    } catch {
      // Sem a preparação, o teclado prepara na hora do envio
    } finally {
      running = false;
    }
  };

  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(run, WARMUP_DELAY_MS);
  };
  soon();
  const offLocker = onLockerChange(soon);
  const appState = AppState.addEventListener('change', state => {
    if (state === 'active') soon();
  });
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    offLocker();
    appState.remove();
  };
}
