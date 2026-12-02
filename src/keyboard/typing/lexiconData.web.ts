/**
 * Versão web (simulador): o Vite não tem `require`, então as listas entram por
 * import normal. No navegador não há o limite de memória do teclado do iPhone.
 */
import type { Lang } from '../../i18n';
import { BIGRAMS_EN } from './bigramsEn';
import { BIGRAMS_ES } from './bigramsEs';
import { BIGRAMS_PT } from './bigramsPt';
import { WORDS_EN } from './wordsEn';
import { WORDS_ES } from './wordsEs';
import { WORDS_PT } from './wordsPt';

export function loadWords(lang: Lang): string {
  return lang === 'en' ? WORDS_EN : lang === 'es' ? WORDS_ES : WORDS_PT;
}

export function loadBigramText(lang: Lang): string {
  return lang === 'en' ? BIGRAMS_EN : lang === 'es' ? BIGRAMS_ES : BIGRAMS_PT;
}
