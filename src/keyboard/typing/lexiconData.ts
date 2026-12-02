/**
 * Listas de palavras e de "seguintes" (bigramas) de cada idioma, carregadas só
 * quando o idioma é usado.
 *
 * No iPhone o teclado inteiro (React Native + nosso JS) tem ~60–70 MB de memória:
 * antes as 3 listas (≈2,2 MB de texto, o dobro na memória com acentos) entravam
 * todas logo ao abrir. Com o `require` dentro da função, o Metro só roda o módulo
 * do idioma pedido — quem digita só em português nunca carrega inglês e espanhol.
 *
 * (Na versão web, lexiconData.web.ts carrega tudo de uma vez: lá não há limite.)
 */
import type { Lang } from '../../i18n';

/* eslint-disable @typescript-eslint/no-var-requires */

/** Palavras do idioma, da mais para a menos usada, separadas por espaço. */
export function loadWords(lang: Lang): string {
  if (lang === 'en') return require('./wordsEn').WORDS_EN as string;
  if (lang === 'es') return require('./wordsEs').WORDS_ES as string;
  return require('./wordsPt').WORDS_PT as string;
}

/** Bigramas do idioma: "palavra<TAB>seguinte:força ..." por linha, em ordem alfabética. */
export function loadBigramText(lang: Lang): string {
  if (lang === 'en') return require('./bigramsEn').BIGRAMS_EN as string;
  if (lang === 'es') return require('./bigramsEs').BIGRAMS_ES as string;
  return require('./bigramsPt').BIGRAMS_PT as string;
}
