/**
 * O áudio que está tocando agora: tocar, pausar e andar pela barra de tempo. Um só para o
 * app (ou para o teclado) inteiro: tocar outro para o anterior. O botão ▶ e a barra
 * (AudioPlayButton, AudioTimeline) mostram este mesmo estado.
 */
import { useSyncExternalStore } from 'react';
import { audioStatus, canSeek, pauseAudio, playAudio, resumeAudio, seekAudio, stopAudio } from './AudioPlayer';

export interface Playback {
  uri: string | null;
  playing: boolean;
  /** Em milissegundos; duration 0 = o aparelho ainda não sabe. */
  position: number;
  duration: number;
  failed: boolean;
}

const IDLE: Playback = { uri: null, playing: false, position: 0, duration: 0, failed: false };
const POLL_MS = 200;
/** A barra solta no fim: toca o finalzinho em vez de terminar na hora. */
const END_MARGIN_MS = 300;

let state: Playback = IDLE;
/** O áudio está aberto no aparelho (tocando ou pausado): dá para continuar de onde parou. */
let open = false;
/** Cada toque para tocar tem um número: o que vier de um anterior é ignorado. */
let session = 0;
/** Enquanto o aparelho anda até o ponto pedido, a posição que ele diz ainda é a de antes. */
let seeking = 0;
let seekId = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

function set(patch: Partial<Playback>) {
  state = { ...state, ...patch };
  listeners.forEach(fn => fn());
}

function poll(on: boolean) {
  if (timer) clearInterval(timer);
  timer = undefined;
  if (!on || !canSeek) return;
  const mine = session;
  timer = setInterval(async () => {
    if (seeking) return;
    const s = await audioStatus();
    if (!s || mine !== session || seeking || !state.playing) return;
    set({ position: s.position, duration: s.duration || state.duration });
  }, POLL_MS);
}

async function jump(ms: number) {
  const mine = ++seekId;
  seeking = mine;
  try {
    await seekAudio(ms);
  } finally {
    // Um pedido mais novo ainda está andando
    if (seeking === mine) seeking = 0;
  }
}

async function start(uri: string, from: number, duration: number) {
  const mine = ++session;
  seeking = 0;
  open = true;
  set({ uri, playing: true, position: from, duration, failed: false });
  try {
    const done = playAudio(uri);
    if (from > 0) jump(from).catch(() => {});
    poll(true);
    const ended = await done;
    if (mine !== session) return;
    // Acabou: volta ao começo. Parado por fora: fica onde estava
    set({ playing: false, position: ended ? 0 : state.position });
  } catch {
    if (mine === session) set({ playing: false, position: 0, failed: true });
  } finally {
    if (mine === session) {
      open = false;
      poll(false);
    }
  }
}

/** ▶ / pausa. `duration`: a do atalho, enquanto o aparelho não diz a dele. */
export async function toggleAudio(uri: string, duration = 0): Promise<void> {
  if (state.uri !== uri) return start(uri, 0, duration);
  if (!state.playing) {
    if (!open) return start(uri, state.position, state.duration || duration);
    set({ playing: true });
    poll(true);
    return resumeAudio();
  }
  // Versão nativa sem pausa: para, como antes
  if (!canSeek) return releaseAudio(uri);
  set({ playing: false });
  poll(false);
  return pauseAudio();
}

/** Soltou a barra num ponto: toca dali. */
export async function playFrom(uri: string, ms: number, duration = 0): Promise<void> {
  const total = (state.uri === uri && state.duration) || duration;
  const to = Math.max(0, total ? Math.min(ms, total - END_MARGIN_MS) : ms);
  if (state.uri !== uri || !open) return start(uri, to, total);
  const resume = !state.playing;
  set({ position: to, playing: true });
  await jump(to).catch(() => {});
  if (resume && state.uri === uri) {
    await resumeAudio();
    poll(true);
  }
}

/** Saiu da tela: para, se for este. */
export function releaseAudio(uri: string): void {
  if (state.uri !== uri) return;
  session++;
  open = false;
  poll(false);
  set(IDLE);
  stopAudio();
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

/** O estado deste áudio; null = é outro que está tocando (ou nenhum). */
export function useAudioPlayback(uri: string | undefined): Playback | null {
  return useSyncExternalStore(subscribe, () => (uri && state.uri === uri ? state : null));
}
