/**
 * O tempo e o toque dos planos de fundo animados (backgroundSksl.ts).
 *
 * Leve de propósito:
 *  - 30 quadros por segundo, só enquanto a pessoa mexe no app e por ACTIVE_MS depois do
 *    último toque; parado, o fundo congela no último quadro (nada é redesenhado);
 *  - com o app em segundo plano ou no modo leve (celular fraco, economia de bateria),
 *    não anima;
 *  - o toque fica forte onde o dedo está e se desfaz em ~0,8 s depois de soltar.
 *
 * Quem desenha (o fundo e as peças de vidro do Skia) assina com `useBackgroundFrame`.
 */
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

export interface BackgroundFrame {
  /** Segundos de animação (só correm enquanto anima). */
  time: number;
  /** Onde o dedo está (pt, na cena) e a força do toque (0–1). */
  touch: [number, number, number];
}

const FRAME_MS = 1000 / 30;
/** Depois do último toque, o fundo ainda se move por este tempo e então para. */
const ACTIVE_MS = 8000;
/** O toque some em ~0,8 s depois de soltar. */
const TOUCH_FADE_PER_S = 1.25;

let frame: BackgroundFrame = { time: 0, touch: [0, 0, 0] };
const listeners = new Set<(f: BackgroundFrame) => void>();
let activeUntil = 0;
let running = false;
let lastTick = 0;
let fingerDown = false;
let finger: [number, number] = [0, 0];
let enabled = true;
let foreground = AppState.currentState === 'active';

AppState.addEventListener('change', state => {
  foreground = state === 'active';
  if (foreground) wake();
});

function tick() {
  if (!running) return;
  const now = Date.now();
  if (!enabled || !foreground || (now > activeUntil && !fingerDown && frame.touch[2] <= 0)) {
    running = false;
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
  if (on) wake();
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
    wake();
  },
};

export function getBackgroundFrame(): BackgroundFrame {
  return frame;
}

/** O quadro atual do fundo (o componente redesenha a cada quadro, só enquanto anima). */
export function useBackgroundFrame(): BackgroundFrame {
  const [current, setCurrent] = useState(frame);
  useEffect(() => {
    listeners.add(setCurrent);
    setCurrent(frame);
    return () => {
      listeners.delete(setCurrent);
    };
  }, []);
  return current;
}

// Ao abrir o app, alguns segundos de movimento
wake();
