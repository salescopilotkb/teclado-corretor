/**
 * O tempo e o toque dos planos de fundo animados (backgroundSksl.ts).
 *
 * Leve de propósito (a 1.0.85 travava o app: o Skia desenha na thread principal do
 * Android e cada quadro redesenhava o fundo e todas as peças de vidro):
 *  - só anima depois de um toque, por ACTIVE_MS, a 20 quadros por segundo; parado, o
 *    fundo congela no último quadro (nada é redesenhado). Ao abrir o app não anima;
 *  - com o app em segundo plano ou no modo leve (celular fraco, economia de bateria),
 *    não anima;
 *  - o fundo acompanha cada quadro (useBackgroundFrame); as peças de vidro do Skia só
 *    se atualizam quando o fundo para (useSettledBackgroundFrame);
 *  - o toque fica forte onde o dedo está e se desfaz em ~0,8 s depois de soltar.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export interface BackgroundFrame {
  /** Segundos de animação (só correm enquanto anima). */
  time: number;
  /** Onde o dedo está (pt, na cena) e a força do toque (0–1). */
  touch: [number, number, number];
}

const FRAME_MS = 1000 / 20;
/** Depois do último toque, o fundo ainda se move por este tempo e então para. */
const ACTIVE_MS = 4000;
/** O toque some em ~0,8 s depois de soltar. */
const TOUCH_FADE_PER_S = 1.25;

let frame: BackgroundFrame = { time: 0, touch: [0, 0, 0] };
let settled: BackgroundFrame = frame;
const listeners = new Set<(f: BackgroundFrame) => void>();
const settledListeners = new Set<(f: BackgroundFrame) => void>();
let activeUntil = 0;
let running = false;
let lastTick = 0;
let fingerDown = false;
let finger: [number, number] = [0, 0];
let enabled = true;
let foreground = AppState.currentState === 'active';

AppState.addEventListener('change', state => {
  foreground = state === 'active';
});

function stop() {
  running = false;
  // Parou: as peças de vidro mostram este quadro
  settled = { time: frame.time, touch: [frame.touch[0], frame.touch[1], 0] };
  frame = settled;
  listeners.forEach(cb => cb(frame));
  settledListeners.forEach(cb => cb(settled));
}

function tick() {
  if (!running) return;
  const now = Date.now();
  if (!enabled || !foreground || (now > activeUntil && !fingerDown && frame.touch[2] <= 0)) {
    stop();
    return;
  }
  const dt = Math.min((now - lastTick) / 1000, 0.1);
  lastTick = now;
  const strength = fingerDown ? Math.min(1, frame.touch[2] + dt * 6) : Math.max(0, frame.touch[2] - dt * TOUCH_FADE_PER_S);
  frame = { time: frame.time + dt, touch: [finger[0], finger[1], strength] };
  listeners.forEach(cb => cb(frame));
  setTimeout(tick, FRAME_MS);
}

/** Começa (ou continua) a animar. */
function wake() {
  activeUntil = Date.now() + ACTIVE_MS;
  if (running || !enabled || !foreground) return;
  running = true;
  lastTick = Date.now();
  setTimeout(tick, FRAME_MS);
}

/** Modo leve: o fundo não anima (fica no quadro atual). */
export function setBackgroundAnimation(on: boolean) {
  enabled = on;
}

/** Toques na tela (coordenadas da cena, pt): o fundo reage e volta a se mover. */
export const backgroundTouch = {
  start(x: number, y: number) {
    fingerDown = true;
    finger = [x, y];
    wake();
  },
  move(x: number, y: number) {
    finger = [x, y];
    activeUntil = Date.now() + ACTIVE_MS;
  },
  end() {
    fingerDown = false;
    if (running) activeUntil = Date.now() + ACTIVE_MS;
  },
};

function useFrom(set: Set<(f: BackgroundFrame) => void>, initial: () => BackgroundFrame): BackgroundFrame {
  const [current, setCurrent] = useState(initial);
  useEffect(() => {
    set.add(setCurrent);
    setCurrent(initial());
    return () => {
      set.delete(setCurrent);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return current;
}

/** O quadro atual do fundo (o fundo redesenha a cada quadro, só enquanto anima). */
export function useBackgroundFrame(): BackgroundFrame {
  return useFrom(listeners, () => frame);
}

/** O último quadro parado do fundo (as peças de vidro só redesenham quando ele para). */
export function useSettledBackgroundFrame(): BackgroundFrame {
  return useFrom(settledListeners, () => settled);
}
