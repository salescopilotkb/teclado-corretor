/**
 * iPhone: o app deixa prontos, aos poucos, os vídeos do Locker que aparecem no teclado
 * (o módulo: SmartVideo.ts). Só com o app aberto, nesta ordem:
 *   1. o que o teclado tentou e não conseguiu, por falta de memória: a pessoa está esperando,
 *      então começa na hora, em qualquer internet e com o andamento na tela (`onVideoPrep`);
 *   2. os maiores que o limite: sem a versão pronta, o teclado levaria minutos em cada um;
 *   3. os outros: o teclado só precisaria baixar;
 *   4. os que o teclado preparou numa qualidade menor do que caberia.
 * Do 2 ao 4: só no Wi-Fi, do mais novo ao mais antigo, até encher o espaço reservado.
 */
import { AppState } from 'react-native';
import { keyboardView } from '../files/files';
import { onLockerChange } from '../files/locker';
import { Repo } from '../storage/storage';
import type { SavedFile, TriedVideo } from '../types';
import { keepAwake } from './keepAwake';
import { isVideoOnTheWay, isVideoUploading, onVideoUploadsDone, SmartVideo } from './SmartVideo';
import type { VideoState } from './SmartVideo';

const MB = 1024 * 1024;
/** Espera o Locker sossegar antes de começar (vários avisos seguidos viram um). */
const WARMUP_DELAY_MS = 8000;
/** O vídeo que a pessoa espera parou: continua depois disto (sem internet / o app tinha saído da frente). */
const OFFLINE_RETRY_MS = 10000;
const PAUSED_RETRY_MS = 1000;
/** Fica abaixo do 1 GB do cache nativo: senão um vídeo novo tiraria outro, que baixaria de novo. */
const WARMUP_BUDGET = 700 * MB;
/** Quanto baixa por abertura do app: um Locker cheio de vídeos grandes fica pronto em alguns dias. */
const WARMUP_DOWNLOAD = 3 * 1024 * MB;
/** Parou no meio tantas vezes (a pessoa nunca fica o bastante no app): deixa para o teclado. */
const MAX_STOPS = 4;
/** Só conta como parada se o app ficou aberto pelo menos isto (abrir e fechar logo não diz nada). */
const STOP_AFTER_MS = 20000;
const HISTORY_MS = 7 * 24 * 60 * 60 * 1000;

// ── O que aparece na tela (src/app/components/VideoPrepBanner.tsx) ─────────

/** O vídeo que o teclado pediu. waiting = sem internet, continua sozinho; failed = não deu (`reason`). */
export interface VideoPrep {
  title: string;
  state: 'preparing' | 'waiting' | 'ready' | 'failed';
  phase: 'download' | 'optimize';
  /** 0 a 1 */
  progress: number;
  reason?: string;
}

let prep: VideoPrep | null = null;
const prepListeners = new Set<(prep: VideoPrep | null) => void>();

function publish(next: VideoPrep | null) {
  prep = next;
  prepListeners.forEach(fn => fn(next));
}

/** Acompanha o vídeo que o teclado pediu (recebe na hora o de agora; null = nenhum). */
export function onVideoPrep(fn: (prep: VideoPrep | null) => void): () => void {
  prepListeners.add(fn);
  fn(prep);
  return () => {
    prepListeners.delete(fn);
  };
}

/** A pessoa fechou o aviso. */
export const dismissVideoPrep = (): void => publish(null);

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
  /** Preparando os que o teclado pediu / os outros. */
  let asking = false;
  let warming = false;
  /** Chegou vídeo novo com a fila andando: refaz a fila. */
  let again = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let downloaded = 0;
  /** Não deram certo agora (sem espaço, link que não abre): tenta de novo na próxima volta ao app. */
  const skipped = new Set<string>();
  /** O aviso final já apareceu numa volta ao app. */
  let shownAgain = false;
  const inFront = () => !stopped && AppState.currentState === 'active';

  const inKeyboard = (...types: Array<SavedFile['type']>) => keyboardView(Repo.getFiles()).files.filter(f => types.includes(f.type) && !!f.url);

  const withStates = async (videos: SavedFile[]): Promise<Array<{ video: SavedFile; state: VideoState }>> => {
    const states = await native.states(videos.map(v => v.url));
    return videos.map((video, i) => ({ video, state: states[i] })).filter(({ video }) => !skipped.has(videoKey(video.url)));
  };

  /** Baixa e prepara um. offline e paused = agora não dá mais; failed = este não deu, segue para o próximo. */
  const prepare = async (video: SavedFile, urgent: boolean): Promise<{ state: 'ready' | 'offline' | 'paused' | 'failed'; reason?: string }> => {
    const start = Date.now();
    try {
      const done = await native.prepareRemote(video.url, video.size ?? 0, urgent);
      if (!done) return { state: 'offline' };
      if ('interrupted' in done) {
        // Cedeu a vez a um envio: não conta como parada
        const gaveWay = urgent || isVideoUploading() || asking;
        if (!gaveWay && Date.now() - start > STOP_AFTER_MS) remember(video.url, before => ({ stops: before.stops + 1 }));
        return { state: 'paused' };
      }
      remember(video.url, null);
      downloaded += video.size ?? 0;
      return { state: 'ready' };
    } catch (e) {
      const { code, message } = e as { code?: string; message?: string };
      skipped.add(videoKey(video.url));
      if (code === 'E_VIDEO') {
        remember(video.url, () => ({ failed: true }));
        // Baixou e não serviu
        downloaded += video.size ?? 0;
      }
      return { state: 'failed', reason: message };
    }
  };

  /** O que o teclado pediu, com o andamento na tela e sem deixar a tela apagar. */
  const prepareAsked = async () => {
    if (asking || !inFront()) return;
    asking = true;
    let release = () => {};
    try {
      while (inFront()) {
        // O teclado reconhece o vídeo pelo conteúdo: no Locker, ele pode estar sem o tipo (other)
        const next = (await withStates(inKeyboard('video', 'other'))).find(v => v.state === 'wanted');
        // Saiu da conta no meio: nem baixa, e o nome do vídeo não aparece para a próxima
        if (stopped) break;
        if (!next) {
          // O que esperava já ficou pronto pelo teclado, ou saiu do Locker
          if (prep?.state === 'waiting') publish(null);
          break;
        }
        release = keepAwake();
        const { title } = next.video;
        publish({ title, state: 'preparing', phase: 'download', progress: 0 });
        const poll = setInterval(() => {
          native
            .getProgress()
            .then(now => prep?.state === 'preparing' && publish({ ...prep, ...now }))
            .catch(() => {});
        }, 1000);
        const result = await prepare(next.video, true).finally(() => clearInterval(poll));
        release();
        if (stopped) break;
        if (result.state === 'paused' || result.state === 'offline') {
          publish({ title, state: 'waiting', phase: 'download', progress: 0 });
          if (retry) clearTimeout(retry);
          retry = setTimeout(prepareAsked, result.state === 'offline' ? OFFLINE_RETRY_MS : PAUSED_RETRY_MS);
          break;
        }
        shownAgain = false;
        publish({ title, state: result.state, phase: 'optimize', progress: 1, reason: result.reason });
      }
    } catch {
      // Sem a preparação, o teclado explica o motivo ao tentar de novo
    } finally {
      release();
      asking = false;
      // Os outros esperavam por este
      warmLater();
    }
  };

  const warm = async () => {
    if (!inFront() || asking || isVideoUploading()) return;
    if (warming) {
      again = true;
      return;
    }
    warming = true;
    try {
      const { limitMB } = await native.getConfig();
      const tried = triedVideos();
      const stops = (v: SavedFile) => tried[videoKey(v.url)]?.stops ?? 0;
      const queue = (await withStates(pickForRoom(inKeyboard('video'), limitMB * MB)))
        .filter(({ video }) => !tried[videoKey(video.url)]?.failed && stops(video) < MAX_STOPS)
        // O sort não troca a ordem de iguais: primeiro os que pararam menos vezes
        .sort((a, b) => stops(a.video) - stops(b.video));
      const missing = queue.filter(q => q.state === 'missing');
      for (const { video } of [...missing, ...queue.filter(q => q.state === 'reduced')]) {
        if (again || asking || isVideoUploading() || !inFront()) break;
        if (isVideoOnTheWay(video.url)) continue;
        if (downloaded > 0 && downloaded + (video.size ?? 0) > WARMUP_DOWNLOAD) continue;
        const { state } = await prepare(video, false);
        if (state === 'paused' || state === 'offline') break;
      }
    } catch {
      // Sem a preparação, o teclado prepara na hora do envio
    } finally {
      warming = false;
      if (again) {
        again = false;
        wake();
      }
    }
  };

  function warmLater() {
    if (timer) clearTimeout(timer);
    timer = stopped ? null : setTimeout(warm, WARMUP_DELAY_MS);
  }

  /** O que o teclado pediu começa já; os outros, quando tudo sossegar. */
  function wake() {
    if (stopped) return;
    prepareAsked();
    warmLater();
  }

  wake();
  const offLocker = onLockerChange(wake);
  const offUploads = onVideoUploadsDone(wake);
  const appState = AppState.addEventListener('change', state => {
    if (state !== 'active') return;
    skipped.clear();
    // O aviso final sai na segunda volta: na primeira, a tela pode ter apagado antes de a pessoa ver
    if (prep?.state === 'ready' || prep?.state === 'failed') {
      if (shownAgain) publish(null);
      shownAgain = true;
    }
    wake();
  });
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    if (retry) clearTimeout(retry);
    offLocker();
    offUploads();
    appState.remove();
    publish(null);
  };
}
