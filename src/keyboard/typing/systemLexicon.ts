/**
 * Palavras que o iPhone entrega ao teclado (UILexicon): os nomes da agenda de contatos
 * e as substituições de texto da pessoa (Ajustes › Geral › Teclado › Substituição de
 * Texto, como "obg" → "obrigado").
 *
 *  - Nomes: o corretor não troca "Lindeusa" por outra palavra, sugere o nome ao começar
 *    a digitar, devolve o acento ("joao" → "João") e usa o nome para separar palavras
 *    coladas ("obrigadojoao" → "obrigado João").
 *  - Substituições: o atalho vira o texto dela ao apertar espaço ou pontuação, como no
 *    teclado da Apple, e o texto aparece na barra enquanto o atalho é digitado.
 *
 * Fica só na memória do teclado: não entra no "Meu dicionário", não é gravado no
 * aparelho e não vai para a nuvem. No Android e na versão web a lista fica vazia.
 */
import { toKey } from './lexicon';

export interface SystemLexiconEntry {
  /** O que a pessoa digita ("obg"; no caso de um nome, o próprio nome). */
  input: string;
  /** O que entra no texto ("obrigado"; ou o nome). */
  text: string;
}

/** Nome em minúsculas ("joão") → como se escreve ("João"). */
let names = new Map<string, string>();
/** Chave sem acento ("joao") → como se escreve ("João"): devolve o acento. */
let namesByKey = new Map<string, string>();
/** Atalho em minúsculas ("obg") → texto ("obrigado"). */
let shortcuts = new Map<string, string>();
let version = 0;

/** Muda a cada lista nova: quem guarda sugestões prontas sabe quando refazer. */
export const systemLexiconVersion = () => version;

/** Uma palavra só, com letras (nome de contato). Frases e números não entram. */
const NAME = /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]{2,30}$/;
/** Limites: uma agenda enorme não pode pesar na memória do teclado. */
const MAX_NAMES = 4000;
const MAX_SHORTCUTS = 500;

/** Troca a lista inteira (o teclado relê do iPhone de tempos em tempos). */
export function setSystemLexicon(entries: SystemLexiconEntry[]) {
  const nextNames = new Map<string, string>();
  const nextByKey = new Map<string, string>();
  const nextShortcuts = new Map<string, string>();
  for (const { input, text } of entries) {
    if (!input || !text) continue;
    const typed = input.trim();
    const out = text.trim();
    if (!typed || !out) continue;
    if (typed === out) {
      // Nome de contato (o iPhone entrega nome e sobrenome separados)
      if (!NAME.test(typed) || nextNames.size >= MAX_NAMES) continue;
      // Nome tudo em minúsculas na agenda não muda o jeito de escrever: só o que tem maiúscula
      const lower = typed.toLowerCase();
      if (!nextNames.has(lower)) nextNames.set(lower, typed);
      const key = toKey(typed);
      if (!nextByKey.has(key)) nextByKey.set(key, typed);
    } else if (!/\s/.test(typed) && nextShortcuts.size < MAX_SHORTCUTS) {
      // Substituição de texto: o atalho é uma "palavra" (sem espaço)
      nextShortcuts.set(typed.toLowerCase(), out);
    }
  }
  const same =
    nextNames.size === names.size &&
    nextShortcuts.size === shortcuts.size &&
    [...nextNames].every(([k, v]) => names.get(k) === v) &&
    [...nextShortcuts].every(([k, v]) => shortcuts.get(k) === v);
  if (same) return;
  names = nextNames;
  namesByKey = nextByKey;
  shortcuts = nextShortcuts;
  version++;
}

/** A palavra é um nome da agenda, escrito como está (ignorando maiúsculas)? */
export const isSystemName = (word: string) => names.has(word.toLowerCase());

/** Como o nome se escreve ("João"), pela chave sem acento; undefined se não é nome da agenda. */
export const systemNameByKey = (key: string) => namesByKey.get(key);

/** Os nomes da agenda (para completar e para corrigir nomes digitados errado). */
export function systemNames(): IterableIterator<string> {
  return names.values();
}

/** O texto da substituição se `word` é um atalho ("obg" → "obrigado"), ou undefined. */
export const shortcutFor = (word: string) => (word ? shortcuts.get(word.toLowerCase()) : undefined);
