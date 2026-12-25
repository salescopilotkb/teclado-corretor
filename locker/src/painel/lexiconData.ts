/**
 * Dicionários do teclado, no painel: aqui ninguém digita no teclado KEYCON, só a tela
 * Configurações do teclado consulta se uma palavra já está no dicionário. Por isso as
 * listas só são baixadas quando essa tela abre (KeyboardSettings.tsx).
 */
import type { Lang } from '../../../src/i18n';

const words: Partial<Record<Lang, string>> = {};

/** Os três idiomas: a tela deixa trocar o idioma da digitação. */
export async function prepareWords(): Promise<void> {
  const [en, es, pt] = await Promise.all([
    import('../../../src/keyboard/typing/wordsEn'),
    import('../../../src/keyboard/typing/wordsEs'),
    import('../../../src/keyboard/typing/wordsPt'),
  ]);
  words.en = en.WORDS_EN;
  words.es = es.WORDS_ES;
  words.pt = pt.WORDS_PT;
}

export const loadWords = (lang: Lang): string => words[lang] ?? '';
export const loadBigramText = (_lang: Lang): string => '';
