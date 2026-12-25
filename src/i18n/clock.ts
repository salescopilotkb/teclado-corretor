/**
 * Horas na tela: 12 horas com AM/PM para quem está nos Estados Unidos ou no Canadá (em
 * qualquer idioma) ou usa o app em inglês; 24 horas para os outros. É só a aparência: o
 * que se grava e sincroniza é sempre "HH:MM".
 */
import { getLanguage } from './index';
import type { Lang } from './index';
import type { CountryId } from '../types';

let clockCountry: CountryId | null = null;

/** País do perfil (applyProfileLanguages chama ao carregar ou trocar o perfil). */
export function setClockCountry(country: CountryId): void {
  clockCountry = country;
}

/** lang: o idioma do texto (nas mensagens ao cliente, o de venda). */
export function uses12h(lang: Lang = getLanguage()): boolean {
  return lang === 'en' || clockCountry === 'US' || clockCountry === 'CA';
}

/** "14:07" → "2:07 PM" ou "14:07". */
export function formatClock(time: string, lang?: Lang): string {
  const m = time.match(/^(\d{1,2}):(\d{2})/);
  if (!m || !uses12h(lang)) return time;
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
}
