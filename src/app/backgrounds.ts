/**
 * Planos de fundo do app: 6 desenhos da marca, cada um no modo escuro e no claro, com fundo
 * de cor sólida (desenhados por scripts/render_backgrounds.ts), parados atrás das telas.
 * "Brilho" é o padrão; a
 * pessoa escolhe em Ajustes › Aparência e a escolha de cada modo fica neste aparelho.
 */
import { useEffect, useState } from 'react';
import { storage } from '../storage/storage';
import darkBrilho from '../assets/backgrounds/dark-brilho.jpg';
import lightBrilho from '../assets/backgrounds/light-brilho.jpg';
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
export type BackgroundId = 'brilho' | 'fios' | 'ondas' | 'facetas' | 'teclas' | 'contornos' | 'orbitas';

/** Imagem importada: id do asset no Metro, URL na web (Vite). */
export type BackgroundSource = number | string;

export interface AppBackground {
  id: BackgroundId;
  /** Nome na tela (passa pelo t()). */
  label: string;
  dark: BackgroundSource;
  light: BackgroundSource;
}

export const BACKGROUNDS: AppBackground[] = [
  // Padrão do layout novo: escuro com um brilho coral no alto (scripts/render_glow_background.py)
  { id: 'brilho', label: 'Brilho', dark: darkBrilho, light: lightBrilho },
  { id: 'fios', label: 'Fios', dark: darkFios, light: lightFios },
  { id: 'ondas', label: 'Ondas', dark: darkOndas, light: lightOndas },
  { id: 'facetas', label: 'Facetas', dark: darkFacetas, light: lightFacetas },
  { id: 'teclas', label: 'Teclas', dark: darkTeclas, light: lightTeclas },
  { id: 'contornos', label: 'Contornos', dark: darkContornos, light: lightContornos },
  { id: 'orbitas', label: 'Órbitas', dark: darkOrbitas, light: lightOrbitas },
];

export const DEFAULT_BACKGROUND: BackgroundId = 'brilho';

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
