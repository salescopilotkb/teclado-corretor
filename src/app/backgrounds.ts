/**
 * Planos de fundo do app: 6 desenhos da marca, cada um no modo escuro e no claro, com
 * fundo de cor sólida, que se movem devagar e reagem ao toque. Quem desenha é a GPU
 * (glass/backgroundSksl.ts); "Fios" é o padrão. A pessoa escolhe em Ajustes › Aparência e a
 * escolha de cada modo fica neste aparelho.
 *
 * As imagens JPEG (src/assets/backgrounds, geradas por scripts/render_backgrounds.ts com
 * o mesmo shader) são só o quadro parado: miniaturas da escolha, a versão web e as telas
 * de login/ativação.
 */
import { useEffect, useState } from 'react';
import { storage } from '../storage/storage';
import darkFios from '../assets/backgrounds/dark-fios.jpg';
import darkOndas from '../assets/backgrounds/dark-ondas.jpg';
import darkFacetas from '../assets/backgrounds/dark-facetas.jpg';
import darkTeclas from '../assets/backgrounds/dark-teclas.jpg';
import darkContornos from '../assets/backgrounds/dark-contornos.jpg';
import darkOrbitas from '../assets/backgrounds/dark-orbitas.jpg';
import lightFios from '../assets/backgrounds/light-fios.jpg';
import lightOndas from '../assets/backgrounds/light-ondas.jpg';
import lightFacetas from '../assets/backgrounds/light-facetas.jpg';
import lightTeclas from '../assets/backgrounds/light-teclas.jpg';
import lightContornos from '../assets/backgrounds/light-contornos.jpg';
import lightOrbitas from '../assets/backgrounds/light-orbitas.jpg';

export type BackgroundScheme = 'dark' | 'light';
export type BackgroundId = 'fios' | 'ondas' | 'facetas' | 'teclas' | 'contornos' | 'orbitas';

/** Imagem importada: id do asset no Metro, URL na web (Vite). */
export type BackgroundSource = number | string;

export interface AppBackground {
  id: BackgroundId;
  /** Nome na tela (passa pelo t()). */
  label: string;
  /** Qual desenho do shader (uDesign). */
  design: number;
  dark: BackgroundSource;
  light: BackgroundSource;
}

export const BACKGROUNDS: AppBackground[] = [
  { id: 'fios', label: 'Fios', design: 0, dark: darkFios, light: lightFios },
  { id: 'ondas', label: 'Ondas', design: 1, dark: darkOndas, light: lightOndas },
  { id: 'facetas', label: 'Facetas', design: 2, dark: darkFacetas, light: lightFacetas },
  { id: 'teclas', label: 'Teclas', design: 3, dark: darkTeclas, light: lightTeclas },
  { id: 'contornos', label: 'Contornos', design: 4, dark: darkContornos, light: lightContornos },
  { id: 'orbitas', label: 'Órbitas', design: 5, dark: darkOrbitas, light: lightOrbitas },
];

export const DEFAULT_BACKGROUND: BackgroundId = 'fios';

/** Cores de cada modo: fundo sólido, traço neutro, coral da marca e azul. */
export const BACKGROUND_COLORS: Record<BackgroundScheme, { base: string; ink: string; coral: string; dusk: string }> = {
  dark: { base: '#15171E', ink: '#F5F6F8', coral: '#F17860', dusk: '#4A5F8A' },
  light: { base: '#F1F2F4', ink: '#242833', coral: '#F17860', dusk: '#8FA3C7' },
};

/** "#RRGGBB" → [r, g, b] de 0 a 1 (para os uniforms do shader). */
export function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Uniforms fixos do fundo (o tempo e o toque vêm de backgroundClock). */
export function backgroundUniforms(scheme: BackgroundScheme, id: BackgroundId, scene: { width: number; height: number }) {
  const c = BACKGROUND_COLORS[scheme];
  return {
    uScene: [scene.width, scene.height],
    uDesign: (BACKGROUNDS.find(b => b.id === id) ?? BACKGROUNDS[0]).design,
    uDark: scheme === 'dark' ? 1 : 0,
    uBase: rgb(c.base),
    uInk: rgb(c.ink),
    uCoral: rgb(c.coral),
    uDusk: rgb(c.dusk),
  };
}

/** Para o <Image>: o id do asset no celular, { uri } na web. */
export function backgroundImageSource(source: BackgroundSource): number | { uri: string } {
  return typeof source === 'number' ? source : { uri: source };
}

const KEY = (scheme: BackgroundScheme) => `app.background.${scheme}`;
const listeners = new Set<() => void>();

export function getBackgroundId(scheme: BackgroundScheme): BackgroundId {
  const saved = storage.getString(KEY(scheme));
  return BACKGROUNDS.some(b => b.id === saved) ? (saved as BackgroundId) : DEFAULT_BACKGROUND;
}

export function setBackgroundId(scheme: BackgroundScheme, id: BackgroundId) {
  storage.set(KEY(scheme), id);
  listeners.forEach(cb => cb());
}

export function backgroundSource(scheme: BackgroundScheme, id: BackgroundId = getBackgroundId(scheme)): BackgroundSource {
  const bg = BACKGROUNDS.find(b => b.id === id) ?? BACKGROUNDS[0];
  return bg[scheme];
}

/** O fundo escolhido para o modo (atualiza na hora quando a pessoa troca). */
export function useBackground(scheme: BackgroundScheme): { id: BackgroundId; source: BackgroundSource } {
  const [id, setId] = useState(() => getBackgroundId(scheme));
  useEffect(() => {
    setId(getBackgroundId(scheme));
    const cb = () => setId(getBackgroundId(scheme));
    listeners.add(cb);
    return () => {
      listeners.delete(cb);
    };
  }, [scheme]);
  return { id, source: backgroundSource(scheme, id) };
}
