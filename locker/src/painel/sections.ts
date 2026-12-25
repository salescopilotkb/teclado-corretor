/** As partes do painel e o endereço de cada uma (/?app=...). O Locker usa os endereços dele. */
import type { IconName } from '../icons';

export type PanelSection = 'home' | 'locker' | 'products' | 'shortcuts' | 'agenda' | 'clients' | 'settings';

export const SECTIONS: Array<{ id: PanelSection; label: string; icon: IconName }> = [
  { id: 'home', label: 'Início', icon: 'home' },
  { id: 'locker', label: 'Locker', icon: 'drive' },
  { id: 'products', label: 'Produtos', icon: 'box' },
  { id: 'shortcuts', label: 'Atalhos', icon: 'bolt' },
  { id: 'agenda', label: 'Agenda', icon: 'calendar' },
  { id: 'clients', label: 'CRM', icon: 'team' },
  { id: 'settings', label: 'Ajustes', icon: 'gear' },
];

const PARAM: Partial<Record<PanelSection, string>> = {
  home: 'inicio',
  products: 'produtos',
  shortcuts: 'atalhos',
  agenda: 'agenda',
  clients: 'crm',
  settings: 'ajustes',
};

/** Endereço com ?ver= ou ?pasta= é do Locker (links antigos continuam valendo). */
export function readSection(): PanelSection {
  const q = new URLSearchParams(location.search);
  const app = q.get('app');
  const found = (Object.keys(PARAM) as PanelSection[]).find(k => PARAM[k] === app);
  if (found) return found;
  return q.has('ver') || q.has('pasta') || app === 'locker' ? 'locker' : 'home';
}

/** Na demonstração e na prévia, o resto do endereço fica (?preview, ?lang). */
export function sectionUrl(section: PanelSection): string {
  const q = new URLSearchParams(location.search);
  ['ver', 'pasta', 'app'].forEach(k => q.delete(k));
  q.set('app', PARAM[section] ?? 'locker');
  return `/?${q}`;
}
