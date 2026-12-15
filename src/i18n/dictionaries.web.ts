/** Na web: as traduções entram de uma vez (lá não há limite de memória). */
import { EN } from './en';
import { ES } from './es';

export function loadDictionary(lang: 'en' | 'es'): Record<string, string> {
  return lang === 'en' ? EN : ES;
}
