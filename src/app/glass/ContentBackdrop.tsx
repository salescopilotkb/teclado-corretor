/**
 * O que passa por baixo da barra de vidro (Android e iPhone).
 *
 * O vidro do Skia não lê a tela sozinho: ele só conhece a aurora do fundo. Para a
 * barra de baixo deformar os cards, fotos e textos que rolam por trás dela, este
 * hook tira fotos do conteúdo (Skia makeImageFromView) e o GlassPane usa a foto
 * como fundo do vidro (GLASS_CONTENT_SKSL).
 *
 * Fotos só quando a tela pode estar mudando:
 *  - enquanto o dedo está na tela e até ~1,5 s depois de soltar (a rolagem continua
 *    sozinha), uma a cada FRAME_MS;
 *  - logo depois de trocar de tela ou de mudar de tamanho;
 *  - e uma a cada IDLE_MS parada (dados que chegam da nuvem, fotos que carregam).
 * Na web (ContentBackdrop.web.tsx) não há fotos: o vidro usa um desfoque do CSS.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GestureResponderEvent, View } from 'react-native';
import { useColors } from '../../keyboard/theme';
import type { Frame } from './GlassScene';
import { loadGlassSkia } from './skia';

type SkImage = import('@shopify/react-native-skia').SkImage;

/** Foto do conteúdo e onde ele está na janela. */
export interface ContentShot {
  image: SkImage;
  frame: Frame;
}

/** Intervalo entre fotos enquanto a tela se mexe (~25 por segundo). */
const FRAME_MS = 40;
/** Depois de soltar o dedo: a rolagem ainda corre um pouco. */
const AFTER_TOUCH_MS = 1500;
/** Parada: uma foto de vez em quando (imagens que terminam de carregar). */
const IDLE_MS = 2000;

export function useContentBackdrop() {
  const colors = useColors();
  const gl = colors.glass ? loadGlassSkia() : null;
  const enabled = !!gl?.glassContent;
  const ref = useRef<View>(null);
  const [shot, setShot] = useState<ContentShot | null>(null);
  const until = useRef(0);
  const running = useRef(false);
  const alive = useRef(true);
  // Fotos antigas liberadas com um passo de atraso (a anterior ainda pode estar na tela)
  const previous = useRef<SkImage | null>(null);
  const current = useRef<SkImage | null>(null);

  const capture = useCallback(async () => {
    const view = ref.current;
    if (!enabled || !gl || !view) return;
    const frame = await new Promise<Frame | null>(resolve =>
      view.measureInWindow((x, y, width, height) => resolve(width > 0 && height > 0 ? { x, y, width, height } : null)),
    );
    if (!frame || !alive.current) return;
    let image: SkImage | null = null;
    try {
      image = await gl.skia.makeImageFromView(ref);
    } catch {
      image = null;
    }
    if (!image || !alive.current) return;
    // Libera a foto de dois passos atrás; a do passo anterior ainda pode estar desenhada
    const stale = previous.current;
    previous.current = current.current;
    current.current = image;
    if (stale) {
      try {
        stale.dispose();
      } catch {
        // já liberada
      }
    }
    setShot({ image, frame });
  }, [enabled, gl]);

  const run = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    try {
      while (alive.current && Date.now() < until.current) {
        const started = Date.now();
        await capture();
        const wait = FRAME_MS - (Date.now() - started);
        await new Promise(resolve => setTimeout(resolve, Math.max(wait, 0)));
      }
    } finally {
      running.current = false;
    }
  }, [capture]);

  /** Mantém as fotos por `ms` a partir de agora. */
  const poke = useCallback(
    (ms: number) => {
      if (!enabled) return;
      until.current = Math.max(until.current, Date.now() + ms);
      run();
    },
    [enabled, run],
  );

  useEffect(() => {
    alive.current = true;
    if (!enabled) return;
    poke(600);
    const idle = setInterval(() => {
      if (!running.current) capture();
    }, IDLE_MS);
    return () => {
      alive.current = false;
      clearInterval(idle);
    };
  }, [enabled, poke, capture]);

  // Sem o vidro de conteúdo (tema sem vidro, Skia ausente): solta a última foto
  useEffect(() => {
    if (!enabled) setShot(null);
  }, [enabled]);

  /** Props para a View do conteúdo (não interferem nos toques). */
  const handlers = {
    onTouchStart: (_e: GestureResponderEvent) => {
      until.current = Number.MAX_SAFE_INTEGER;
      run();
    },
    onTouchEnd: () => {
      until.current = Date.now() + AFTER_TOUCH_MS;
    },
    onTouchCancel: () => {
      until.current = Date.now() + AFTER_TOUCH_MS;
    },
    onLayout: () => poke(600),
  };

  return { ref, shot: enabled ? shot : null, handlers, poke };
}
