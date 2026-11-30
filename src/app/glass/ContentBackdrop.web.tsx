/**
 * Na web não há foto do conteúdo: o <liquid-glass> só refrata a aurora, e a barra
 * usa o desfoque do CSS (backdrop-filter, no GlassPane.web) sobre o que passa por
 * baixo. Mesma API do ContentBackdrop.tsx.
 */
import { useRef } from 'react';
import type { View } from 'react-native';
import type { Frame } from './GlassScene';

export interface ContentShot {
  image: unknown;
  frame: Frame;
}

export function useContentBackdrop() {
  const ref = useRef<View>(null);
  return { ref, shot: null as ContentShot | null, handlers: {}, poke: (_ms: number) => {} };
}
