import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing } from 'react-native';
import { useLiteMode } from '../../keyboard/hooks/useLiteMode';

/**
 * Movimento contínuo de enfeite: só com o app aberto. Celular fraco (ou economizando bateria)
 * e quem pediu "Reduzir movimento" no aparelho ficam com o desenho parado.
 */
export function useMotionAllowed(): boolean {
  const lite = useLiteMode();
  const [reduced, setReduced] = useState(true);
  const [front, setFront] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => setReduced(false));
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    const state = AppState.addEventListener('change', s => setFront(s === 'active'));
    return () => {
      motion.remove();
      state.remove();
    };
  }, []);
  return !lite && !reduced && front;
}

/** 0 → 1 sem parar, na parte nativa (não passa pelo JS a cada quadro). */
export function useLoop(duration: number, play: boolean): Animated.Value {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!play) return undefined;
    const loop = Animated.loop(
      Animated.timing(value, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: true, isInteraction: false }),
    );
    loop.start();
    return () => {
      loop.stop();
      value.setValue(0);
    };
  }, [duration, play, value]);
  return value;
}

const SAMPLES = 24;
const POINTS = Array.from({ length: SAMPLES + 1 }, (_, i) => i / SAMPLES);
/** Ida e volta suave: 0 → 1 → 0, sem salto na repetição. `phase` (0–1) adianta o ciclo. */
const swing = (t: number, phase: number) => (1 - Math.cos(2 * Math.PI * (t + phase))) / 2;

/** De `from` a `to` e de volta, a cada volta do `useLoop`. */
export function wave(loop: Animated.Value, from: number, to: number, phase = 0) {
  return loop.interpolate({ inputRange: POINTS, outputRange: POINTS.map(t => from + (to - from) * swing(t, phase)) });
}

/** O mesmo, em graus. */
export function waveDeg(loop: Animated.Value, from: number, to: number, phase = 0) {
  return loop.interpolate({ inputRange: POINTS, outputRange: POINTS.map(t => `${(from + (to - from) * swing(t, phase)).toFixed(3)}deg`) });
}

/** Quadro a quadro, ida e volta: `position(quadro)` diz onde fica cada quadro na folha de desenhos. */
export function frames(loop: Animated.Value, count: number, position: (frame: number) => number) {
  const input = [0];
  const output = [position(0)];
  const step = (t: number, from: number, to: number) => {
    input.push(t - 1e-4, t + 1e-4);
    output.push(position(from), position(to));
  };
  const turn = (i: number) => Math.acos(1 - (2 * (i + 0.5)) / (count - 1)) / (2 * Math.PI);
  for (let i = 0; i < count - 1; i++) step(turn(i), i, i + 1);
  for (let i = count - 2; i >= 0; i--) step(1 - turn(i), i + 1, i);
  input.push(1);
  output.push(position(0));
  return loop.interpolate({ inputRange: input, outputRange: output });
}
