/**
 * iPhone: o app deixa prontos, aos poucos, os vídeos do Locker que aparecem no teclado
 * (o módulo: SmartVideo.ts). Só com o app aberto e no Wi-Fi, sem avisar ninguém, do mais novo
 * ao mais antigo, até encher o espaço reservado. Nesta ordem:
 *   1. os maiores que o limite: sem a versão pronta, o teclado levaria minutos em cada um;
 *   2. os outros: o teclado só precisaria baixar;
 *   3. os que o teclado preparou numa qualidade menor do que caberia.
 */
import { AppState } from 'react-native';
import { keyboardView } from '../files/files';
import { onLockerChange } from '../files/locker';
import { Repo } from '../storage/storage';
import type { SavedFile, TriedVideo } from '../types';
import { isVideoOnTheWay, isVideoUploading, onVideoUploadsDone, SmartVideo } from './SmartVideo';
import type { VideoState } from './SmartVideo';

const MB = 1024 * 1024;
/** Espera o Locker sossegar antes de começar (vários avisos seguidos viram um). */
const WARMUP_DELAY_MS = 8000;
/** Fica abaixo do 1 GB do cache nativo: senão um vídeo novo tiraria outro, que baixaria de novo. */
const WARMUP_BUDGET = 700 * MB;
/** Quanto baixa por abertura do app: um Locker cheio de vídeos grandes fica pronto em alguns dias. */
const WARMUP_DOWNLOAD = 3 * 1024 * MB;
/** Parou no meio tantas vezes (a pessoa nunca fica o bastante no app): deixa para o teclado. */
const MAX_STOPS = 4;
/** Só conta como parada se o app ficou aberto pelo menos isto (abrir e fechar logo não diz nada). */
const STOP_AFTER_MS = 20000;
const HISTORY_MS = 7 * 24 * 60 * 60 * 1000;

// ── O que já foi tentado (fica gravado: vale entre uma abertura e outra) ───

/** O endereço sem a assinatura, que muda quando o link é renovado (a mesma regra do keyForURL nativo). */
const videoKey = (url: string) => (/\?.*(X-Amz-|token=)/.test(url) ? url.split('?')[0] : url);

function triedVideos(): Record<string, TriedVideo> {
  const recent = Object.entries(Repo.getTriedVideos()).filter(([, tried]) => Date.now() - tried.at < HISTORY_MS);
  return Object.fromEntries(recent);
}

/** Anota como foi (null = deu certo: esquece as tentativas). */
function remember(url: string, change: ((before: TriedVideo) => Partial<TriedVideo>) | null) {
  const all = triedVideos();
  const key = videoKey(url);
  if (change) {
    const before = all[key] ?? { at: 0, stops: 0 };
    all[key] = { ...before, ...change(before), at: Date.now() };
  } else delete all[key];
  Repo.setTriedVideos(all);
}

// ── A fila ─────────────────────────────────────────────────────────────────

/** Os que cabem no espaço reservado, contando os que já estão prontos (eles também ocupam). */
function pickForRoom(videos: SavedFile[], limit: number): SavedFile[] {
  // Depois de "Apagar vídeos prontos", só os que chegaram ao Locker de lá para cá
  const cleared = Date.parse(Repo.getVideosClearedAt()) || 0;
  const created = (v: SavedFile) => Date.parse(v.createdAt) || 0;
  const newest = videos.filter(v => created(v) > cleared || !cleared).sort((a, b) => created(b) - created(a));
  const heavy = (v: SavedFile) => !v.size || v.size > limit;
  let room = WARMUP_BUDGET;
  return [...newest.filter(heavy), ...newest.filter(v => !heavy(v))].filter(v => {
    const needs = Math.min(v.size || limit, limit);
    if (needs > room) return false;
    room -= needs;
    return true;
  });
}

/** Começa a preparar os vídeos do Locker; devolve como parar. */
export function startVideoWarmup(): () => void {
  const native = SmartVideo;
  if (!native) return () => {};
  let stopped = false;
  let warming = false;
  /** Chegou vídeo novo com a fila andando: refaz a fila. */
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let downloaded = 0;
  /** Não deram certo agora (sem espaço, link que não abre): tenta de novo na próxima volta ao app. */
  const skipped = new Set<string>();
  const inFront = () => !stopped && AppState.currentState === 'active';

  const withStates = async (videos: SavedFile[]): Promise<Array<{ video: SavedFile; state: VideoState }>> => {
    const states = await native.states(videos.map(v => v.url));
    return videos.map((video, i) => ({ video, state: states[i] })).filter(({ video }) => !skipped.has(videoKey(video.url)));
  };

  /** Baixa e prepara um. offline e paused = agora não dá mais; failed = este não deu, segue para o próximo. */
  const prepare = async (video: SavedFile): Promise<'ready' | 'offline' | 'paused' | 'failed'> => {
    const start = Date.now();
    try {
      const done = await native.prepareRemote(video.url, video.size ?? 0);
      if (!done) return 'offline';
      if ('interrupted' in done) {
        // Cedeu a vez a um envio: não conta como parada
        if (!isVideoUploading() && Date.now() - start > STOP_AFTER_MS) remember(video.url, before => ({ stops: before.stops + 1 }));
        return 'paused';
      }
      remember(video.url, null);
      downloaded += video.size ?? 0;
      return 'ready';
    } catch (e) {
      skipped.add(videoKey(video.url));
      if ((e as { code?: string }).code === 'E_VIDEO') {
        remember(video.url, () => ({ failed: true }));
        // Baixou e não serviu
        downloaded += video.size ?? 0;
      }
      return 'failed';
    }
  };

  const warm = async () => {
    if (!inFront() || isVideoUploading()) return;
    if (warming) {
      again = true;
      return;
    }
    warming = true;
    try {
      const { limitMB } = await native.getConfig();
      const tried = triedVideos();
      const videos = keyboardView(Repo.getFiles()).files.filter(f => f.type === 'video' && !!f.url);
      const stops = (v: SavedFile) => tried[videoKey(v.url)]?.stops ?? 0;
      const queue = (await withStates(pickForRoom(videos, limitMB * MB)))
        .filter(({ video }) => !tried[videoKey(video.url)]?.failed && stops(video) < MAX_STOPS)
        // O sort não troca a ordem de iguais: primeiro os que pararam menos vezes
        .sort((a, b) => stops(a.video) - stops(b.video));
      const missing = queue.filter(q => q.state === 'missing');
      for (const { video } of [...missing, ...queue.filter(q => q.state === 'reduced')]) {
        if (again || isVideoUploading() || !inFront()) break;
        if (isVideoOnTheWay(video.url)) continue;
        if (downloaded > 0 && downloaded + (video.size ?? 0) > WARMUP_DOWNLOAD) continue;
        const state = await prepare(video);
        if (state === 'paused' || state === 'offline') break;
      }
    } catch {
      // Sem a preparação, o teclado prepara na hora do envio
    } finally {
      warming = false;
      if (again) {
        again = false;
        warmLater();
      }
    }
  };

  function warmLater() {
    if (timer) clearTimeout(timer);
    timer = stopped ? null : setTimeout(warm, WARMUP_DELAY_MS);
  }

  warmLater();
  const offLocker = onLockerChange(warmLater);
  const offUploads = onVideoUploadsDone(warmLater);
  const appState = AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    skipped.clear();
    warmLater();
  });
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    offLocker();
    offUploads();
    appState.remove();
  };
}
