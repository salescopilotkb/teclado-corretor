/**
 * Vídeos prontos para o teclado do iPhone colar na conversa (ios/Shared/KeyconSmartVideo.m).
 *
 * O teclado só consegue pôr um vídeo na conversa pela área de transferência, e com vídeo
 * grande isso falha. O módulo nativo guarda no App Group uma segunda versão (MP4, H.264 +
 * AAC) que cabe no limite; o original do Locker continua como está. Aqui, no APP:
 *   - vídeo recém-enviado: prepara a partir do arquivo que ainda está no iPhone;
 *   - vídeos que já estavam no Locker: aos poucos, só no Wi-Fi e com o app aberto.
 * O que não estiver pronto, o próprio teclado prepara na hora do envio.
 *
 * Android e web: sem o módulo, nada acontece.
 */
import { AppState, NativeModules, Platform } from 'react-native';
import { showsInKeyboard } from '../files/files';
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

interface SmartVideoNative {
  getConfig(): Promise<SmartVideoConfig>;
  setConfig(limitMB: number, copyMode: VideoCopyMode): Promise<boolean>;
  prepareLocal(uri: string, remoteUrl: string): Promise<PreparedVideo | null>;
  prepareRemote(remoteUrl: string): Promise<PreparedVideo | null>;
  isPrepared(remoteUrl: string): Promise<boolean>;
  cacheInfo(): Promise<{ files: number; bytes: number }>;
  clearCache(): Promise<boolean>;
}

/** Só no app do iPhone (o teclado usa o módulo direto pelo código nativo). */
export const SmartVideo: SmartVideoNative | null =
  Platform.OS === 'ios' && !KeyboardBridge.isIosKeyboard ? (NativeModules.KeyconSmartVideo ?? null) : null;

/** O vídeo acabou de subir: deixa a versão do teclado pronta, em segundo plano. */
export function prepareUploadedVideo(media: LocalMedia, uploaded: UploadedMedia): void {
  if (!SmartVideo || !uploaded.url || !/^video\//i.test(uploaded.mime || media.mimeType || '')) return;
  // Falhou: o teclado prepara na hora do envio
  SmartVideo.prepareLocal(media.uri, uploaded.url).catch(() => {});
}

/** Espera o Locker sossegar antes de começar (vários avisos seguidos viram um). */
const WARMUP_DELAY_MS = 8000;
const WARMUP_MAX_FILES = 30;
/** Fica abaixo do 1 GB do cache nativo: senão um vídeo novo tiraria outro, que baixaria de novo. */
const WARMUP_BUDGET_MB = 700;

/** Prepara aos poucos os vídeos do Locker que aparecem no teclado, do mais novo ao mais antigo. */
export function startVideoWarmup(): () => void {
  const native = SmartVideo;
  if (!native) return () => {};
  let stopped = false;
  let running = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  /** Não deu para ler ou converter: não baixa de novo nesta abertura do app. */
  const failed = new Set<string>();

  const run = async () => {
    if (running || stopped || AppState.currentState !== 'active') return;
    running = true;
    try {
      const { limitMB } = await native.getConfig();
      const max = Math.min(WARMUP_MAX_FILES, Math.max(1, Math.floor(WARMUP_BUDGET_MB / limitMB)));
      const videos = Repo.getFiles()
        .files.filter(f => f.type === 'video' && !!f.url && showsInKeyboard(f))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, max);
      for (const video of videos) {
        if (stopped || AppState.currentState !== 'active') return;
        if (failed.has(video.id) || (await native.isPrepared(video.url))) continue;
        try {
          // null = sem Wi-Fi ou sem internet: fica para a próxima vez que o app abrir
          if (!(await native.prepareRemote(video.url))) return;
        } catch {
          failed.add(video.id);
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
