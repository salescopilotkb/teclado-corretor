/**
 * Palavras da própria pessoa.
 *
 *  - Palavra NOVA (fora do dicionário: nome de cliente, produto, gíria) entra quando
 *    a pessoa toca nela "entre aspas" na barra de sugestões (acceptWord), quando a
 *    acrescenta em Configurações do teclado › Meu dicionário, ou quando a mantém como
 *    digitou mais de 5 vezes (apelido, palavra inventada). Um erro de uma vez só não
 *    ensina nada; desfazer a correção com ⌫ também não (a correção fica, e a palavra
 *    digitada aparece "entre aspas" para a pessoa escolher, se quiser).
 *  - Palavras alongadas ("Boaaaa", 3+ letras iguais seguidas) nunca entram: são do
 *    momento, não do vocabulário.
 *  - As palavras do dicionário que a pessoa usa contam (sem virar "nova"): ajudam a
 *    ordenar as sugestões e a prever a próxima palavra ("bom" → "dia").
 *
 * Tirar uma palavra (Meu dicionário) deixa uma marca de "tirada" no armazenamento:
 * o teclado e o app guardam cópias na memória, e quem gravar depois junta com o
 * que está gravado, em vez de escrever a palavra tirada de volta.
 *
 * Fica no aparelho, por conta e idioma (userWordsStore), e na cópia da nuvem.
 */
import type { Lang } from '../../i18n';

/** Usos de uma palavra do dicionário que contam como "dela" (ordem das sugestões). */
export const LEARN_THRESHOLD = 2;
/** Palavra desconhecida (apelido, inventada) mantida mais de 5 vezes: entra sozinha. */
const UNKNOWN_LEARN = 6;
/** Limites para não crescer sem fim: ficam as mais usadas e recentes. */
const MAX_WORDS = 3000;
const MAX_PAIRS = 6000;
const SAVE_DELAY_MS = 2000;
/** Por quanto tempo a marca de "tirada" vale (depois disso, ninguém tem cópia antiga). */
const REMOVED_TTL_MS = 60 * 86_400_000;
/** Versão do formato gravado (2 = palavras novas só por pedido explícito). */
const FORMAT = 2;

/** f = como a pessoa escreve ("Lindeusa"); c = usos; t = último dia de uso; e = quando ela marcou como certa (ms). */
interface WordStat {
  f: string;
  c: number;
  t: number;
  e?: number;
  /** Último uso (ms): usos depois de a palavra ser tirada não são apagados pela marca. */
  u?: number;
}

interface LangData {
  v?: number;
  words: Record<string, WordStat>;
  /** "anterior palavra" → usos */
  pairs: Record<string, number>;
  /** palavra → quando foi tirada do dicionário (ms) */
  removed: Record<string, number>;
}

export interface UserWordsStore {
  load(lang: Lang): string | undefined;
  save(lang: Lang, json: string): void;
  /** Agenda a gravação (o teclado espera a pessoa parar de digitar). Sem isto: um timer comum. */
  schedule?(fn: () => void, delayMs: number): void;
}

let store: UserWordsStore | null = null;
/** "anterior" → seguintes com os usos, por dicionário carregado (montado só quando alguém pergunta). */
const pairIndex = new WeakMap<LangData, Map<string, Array<[string, number]>>>();
const data: Partial<Record<Lang, LangData>> = {};
const dirty = new Set<Lang>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;
/** Gravação já pedida ao agendador do teclado (store.schedule). */
let saveQueued = false;

/** O teclado liga o armazenamento do aparelho (MMKV). */
export function setUserWordsStore(next: UserWordsStore) {
  store = next;
  for (const lang of Object.keys(data) as Lang[]) {
    delete data[lang];
    invalidate(lang);
  }
}

const today = () => Math.floor(Date.now() / 86_400_000);

/** "Boaaaa", "kkkkk", "nãooo": 3+ letras iguais seguidas. */
const ELONGATED = /([a-zà-öø-ÿ])\1\1/i;
export const isElongated = (word: string) => ELONGATED.test(word);

/** Lê o que está gravado (null = nada ou corrompido), já no formato novo. */
function readStored(lang: Lang): LangData | null {
  try {
    const raw = store?.load(lang);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LangData>;
    const d: LangData = { v: parsed.v, words: parsed.words ?? {}, pairs: parsed.pairs ?? {}, removed: parsed.removed ?? {} };
    return migrate(d);
  } catch {
    return null;
  }
}

/**
 * Formato antigo: uma palavra fora do dicionário usada 2 vezes já era "certa", e assim
 * entravam erros de propósito. As que já eram "certas" continuam (podem ser nomes que a
 * pessoa quer; quem não quiser tira em Meu dicionário), menos as alongadas ("Boaaaa").
 */
function migrate(d: LangData): LangData {
  if ((d.v ?? 1) >= FORMAT) return d;
  for (const [key, s] of Object.entries(d.words)) {
    if (s.e || s.c < LEARN_THRESHOLD) continue;
    if (isElongated(key)) delete d.words[key];
    else s.e = s.t * 86_400_000;
  }
  d.v = FORMAT;
  return d;
}

function langData(lang: Lang): LangData {
  let d = data[lang];
  if (d) return d;
  d = readStored(lang) ?? { v: FORMAT, words: {}, pairs: {}, removed: {} };
  data[lang] = d;
  return d;
}

/** Tira de `d` as palavras marcadas como tiradas depois de terem sido aceitas. */
function applyRemovals(d: LangData) {
  const now = Date.now();
  for (const [key, at] of Object.entries(d.removed)) {
    if (now - at > REMOVED_TTL_MS) {
      delete d.removed[key];
      continue;
    }
    const w = d.words[key];
    // Sai o que é de antes da marca; aceita ou usada depois dela, fica
    if (w && Math.max(w.e ?? 0, w.u ?? 0) < at) removeKey(d, key);
  }
}

function removeKey(d: LangData, key: string) {
  pairIndex.delete(d);
  delete d.words[key];
  for (const pair of Object.keys(d.pairs)) {
    const [a, b] = pair.split(' ');
    if (a === key || b === key) delete d.pairs[pair];
  }
}

/**
 * Junta com o que está gravado (outra cópia — o app ou o teclado — pode ter gravado
 * depois): soma as marcas de "tirada" e as palavras aceitas lá; o resto fica como aqui.
 */
function mergeStored(lang: Lang, d: LangData) {
  const stored = readStored(lang);
  if (stored) {
    for (const [key, at] of Object.entries(stored.removed)) {
      if (!d.removed[key] || d.removed[key] < at) d.removed[key] = at;
    }
    for (const [key, s] of Object.entries(stored.words)) {
      const mine = d.words[key];
      if (s.e && (!mine || (mine.e ?? 0) < s.e)) d.words[key] = { ...s, c: Math.max(s.c, mine?.c ?? 0) };
    }
  }
  applyRemovals(d);
}

function scheduleSave(lang: Lang) {
  dirty.add(lang);
  if (!store || saveTimer || saveQueued) return;
  if (store.schedule) {
    // Gravar é transformar todo o dicionário em texto: nunca no meio da digitação
    saveQueued = true;
    store.schedule(() => {
      saveQueued = false;
      if (dirty.size) flushUserWords();
    }, SAVE_DELAY_MS);
    return;
  }
  saveTimer = setTimeout(flushUserWords, SAVE_DELAY_MS);
}

/** Grava o que mudou (também chamado ao fechar o teclado). */
export function flushUserWords() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (!store) return;
  for (const lang of dirty) {
    const d = data[lang];
    if (!d) continue;
    mergeStored(lang, d);
    invalidate(lang);
    store.save(lang, JSON.stringify(d));
  }
  dirty.clear();
}

/** Mantém só as mais usadas e recentes quando passa do limite (as aceitas pela pessoa ficam). */
function prune(d: LangData) {
  const words = Object.entries(d.words);
  if (words.length > MAX_WORDS) {
    const now = today();
    const score = (s: WordStat) => (s.e ? Infinity : s.c / (1 + (now - s.t) / 30));
    words.sort((a, b) => score(b[1]) - score(a[1]));
    d.words = Object.fromEntries(words.slice(0, Math.floor(MAX_WORDS * 0.8)));
  }
  const pairs = Object.entries(d.pairs);
  if (pairs.length > MAX_PAIRS) {
    pairs.sort((a, b) => b[1] - a[1]);
    d.pairs = Object.fromEntries(pairs.slice(0, Math.floor(MAX_PAIRS * 0.8)));
    pairIndex.delete(d);
  }
}

const WORD = /^[a-zà-öø-ÿ]+(?:[-'’][a-zà-öø-ÿ]+)*$/i;

function count(d: LangData, word: string, prev: string | undefined, explicit: boolean) {
  const key = word.toLowerCase();
  const old = d.words[key];
  // Começo de frase (prev "^"): a maiúscula é automática, não diz se é nome.
  // No meio da frase, guarda como a pessoa escreve ("Lindeusa", "iFood")
  const form = prev === '^' ? old?.f ?? key : word;
  // Sempre depois de uma marca de "tirada" que exista aqui
  const now = Math.max(Date.now(), (d.removed[key] ?? 0) + 1);
  d.words[key] = {
    u: now,
    f: form,
    c: explicit ? Math.max((old?.c ?? 0) + 1, LEARN_THRESHOLD) : (old?.c ?? 0) + 1,
    t: today(),
    // Aceita depois de tirada: sempre "mais nova" que a marca de tirada
    ...(explicit ? { e: now } : old?.e ? { e: old.e } : {}),
  };
  if (explicit) delete d.removed[key];
  if (prev && prev !== '^' && WORD.test(prev)) {
    const a = prev.toLowerCase();
    const pair = `${a} ${key}`;
    const c = (d.pairs[pair] ?? 0) + 1;
    d.pairs[pair] = c;
    // Índice das seguintes (se já montado): atualiza só este par
    const list = pairIndex.get(d)?.get(a);
    const item = list?.find(x => x[0] === key);
    if (item) item[1] = c;
    else if (list) list.push([key, c]);
    else pairIndex.get(d)?.set(a, [[key, c]]);
  }
}

/**
 * A pessoa terminou de escrever `word` (depois de `prev`, quando houver) e a palavra
 * ficou como ela digitou. Palavra conhecida (`known`): conta o uso (ordem das
 * sugestões, próxima palavra). Palavra desconhecida (apelido, palavra inventada):
 * conta também, e depois de mantida mais de 5 vezes (UNKNOWN_LEARN) entra no
 * dicionário sozinha. Um erro de uma vez só nunca chega lá; alongadas nunca entram.
 */
export function learnWord(lang: Lang, word: string, prev: string | undefined, known: boolean) {
  if (!word || word.length > 30 || !WORD.test(word) || isElongated(word)) return;
  if (!known && word.length < 2) return;
  const d = langData(lang);
  count(d, word, prev, false);
  const s = d.words[word.toLowerCase()];
  // Mantida mais de 5 vezes: é uma palavra dela (marca como aceita, como se tocasse nas aspas)
  // (tirada do Meu dicionário: a contagem recomeçou do zero, precisa de mais 6 usos)
  if (!known && !s.e && s.c >= UNKNOWN_LEARN) s.e = s.u;
  // Conferir o tamanho é percorrer tudo (3 mil palavras, 6 mil pares): não a cada palavra
  if (++learnTick % PRUNE_EVERY === 0) prune(d);
  invalidate(lang);
  scheduleSave(lang);
}

/** De quantas em quantas palavras o limite é conferido (pode passar um pouco, nunca muito). */
const PRUNE_EVERY = 32;
let learnTick = 0;

/**
 * A pessoa tocou na palavra "entre aspas" (ou acrescentou em Meu dicionário): ela é
 * certa daqui em diante. Alongadas ("Boaaaa") ficam só no texto, não no dicionário.
 * true = entrou no dicionário.
 */
export function acceptWord(lang: Lang, word: string, prev?: string): boolean {
  if (!word || word.length < 2 || word.length > 30 || !WORD.test(word) || isElongated(word)) return false;
  const d = langData(lang);
  count(d, word, prev, true);
  prune(d);
  invalidate(lang);
  scheduleSave(lang);
  return true;
}

/** Quantas vezes a pessoa usou a palavra (0 = nunca). */
export function userCount(lang: Lang, word: string): number {
  return langData(lang).words[word.toLowerCase()]?.c ?? 0;
}

/** A pessoa marcou a palavra como certa (vale mesmo fora do dicionário). */
export function isLearned(lang: Lang, word: string): boolean {
  return !!langData(lang).words[word.toLowerCase()]?.e;
}

/** Como a pessoa escreve a palavra ("Lindeusa"), ou undefined. */
export function learnedForm(lang: Lang, word: string): string | undefined {
  return langData(lang).words[word.toLowerCase()]?.f;
}

/** `k`: a chave sem acento (para comparar com o digitado sem refazer a conta a cada tecla). */
type Learned = Array<{ key: string; k: string; form: string; count: number }>;
/** Lista pronta por idioma (consultada a cada tecla): refeita só quando muda. */
const learnedCache: Partial<Record<Lang, Learned>> = {};
/** Muda a cada alteração: quem guarda sugestões prontas sabe quando refazer. */
let version = 0;

/** Algo mudou nas palavras do idioma: refaz as listas prontas. */
function invalidate(lang: Lang) {
  delete learnedCache[lang];
  version++;
}

/** Versão das palavras da pessoa (muda a cada uso aprendido, aceito ou tirado). */
export const userWordsVersion = () => version;

const PLAIN: Record<string, string> = {
  á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a', é: 'e', è: 'e', ê: 'e', ë: 'e', í: 'i', ì: 'i', î: 'i', ï: 'i',
  ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o', ú: 'u', ù: 'u', û: 'u', ü: 'u', ç: 'c', ñ: 'n',
};
const plainKey = (w: string) => w.toLowerCase().replace(/[à-ÿ]/g, c => PLAIN[c] ?? c);

/** Palavras aceitas pela pessoa, com os usos: para completar e corrigir. */
export function learnedWords(lang: Lang): Learned {
  const cached = learnedCache[lang];
  if (cached) return cached;
  const out: Learned = [];
  for (const [key, s] of Object.entries(langData(lang).words)) {
    if (s.e) out.push({ key, k: plainKey(key), form: s.f, count: s.c });
  }
  learnedCache[lang] = out;
  return out;
}

/**
 * "Meu dicionário" (app → Configurações do teclado): tira uma palavra. Ela volta a ser
 * corrigida e sai das sequências em que aparecia. A marca de "tirada" impede que outra
 * cópia (o teclado aberto, a nuvem) a traga de volta.
 */
export function forgetWord(lang: Lang, word: string) {
  const d = langData(lang);
  const key = word.toLowerCase();
  // A marca vale contra tudo o que foi aceito até agora (também no mesmo instante)
  const old = d.words[key];
  const at = Math.max(Date.now(), (old?.e ?? 0) + 1, (old?.u ?? 0) + 1);
  removeKey(d, key);
  d.removed[key] = at;
  invalidate(lang);
  dirty.add(lang);
  flushUserWords();
}

/** "Meu dicionário": a pessoa digita uma palavra para ela valer como certa na hora. */
export function addWord(lang: Lang, word: string): boolean {
  const ok = acceptWord(lang, word.trim());
  if (ok) flushUserWords();
  return ok;
}

/**
 * Relê do aparelho o que mudou (o app pode ter mexido no Meu dicionário com o teclado
 * fechado; no iPhone eles são processos separados). Com algo ainda não gravado aqui,
 * junta em vez de descartar (as palavras tiradas lá saem daqui também).
 */
export function reloadUserWords() {
  for (const lang of Object.keys(data) as Lang[]) {
    const d = data[lang];
    if (dirty.has(lang) && d) mergeStored(lang, d);
    else delete data[lang];
    invalidate(lang);
  }
}

/**
 * Trocou a conta: esquece tudo da anterior, inclusive o que ainda não foi gravado
 * (gravar agora iria para o dicionário da conta nova).
 */
export function resetUserWords() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  dirty.clear();
  for (const lang of Object.keys(data) as Lang[]) delete data[lang];
  for (const lang of Object.keys(learnedCache) as Lang[]) invalidate(lang);
}

/** Apaga tudo o que o teclado aprendeu nestes idiomas (palavras e sequências). */
export function clearUserWords(langs: readonly Lang[]) {
  const now = Date.now();
  for (const lang of langs) {
    const removed: Record<string, number> = {};
    for (const key of Object.keys(langData(lang).words)) removed[key] = now;
    data[lang] = { v: FORMAT, words: {}, pairs: {}, removed };
    invalidate(lang);
    dirty.add(lang);
  }
  flushUserWords();
}

/** Palavra "da pessoa" na cópia na nuvem (sem contagens: não sobe a cada uso). */
export interface SharedWord {
  lang: Lang;
  key: string;
  form: string;
}

/** As palavras aceitas de todos os idiomas (para a cópia na nuvem da conta). */
export function exportLearned(langs: readonly Lang[]): SharedWord[] {
  const out: SharedWord[] = [];
  for (const lang of langs) {
    for (const [key, s] of Object.entries(langData(lang).words)) {
      if (s.e) out.push({ lang, key, form: s.f });
    }
  }
  return out;
}

/**
 * Junta com a cópia na nuvem: a lista que chega é a verdade das palavras aceitas
 * (tirada em outro aparelho = sai daqui; acrescentada lá = entra aqui). As contagens
 * das palavras do dicionário ficam.
 */
export function importLearned(langs: readonly Lang[], list: SharedWord[]) {
  const now = Date.now();
  for (const lang of langs) {
    const d = langData(lang);
    const wanted = new Map(list.filter(w => w.lang === lang).map(w => [w.key, w]));
    let changed = false;
    for (const [key, s] of Object.entries(d.words)) {
      if (s.e && !wanted.has(key)) {
        removeKey(d, key);
        d.removed[key] = now;
        changed = true;
      }
    }
    for (const [key, w] of wanted) {
      if (isElongated(key)) continue;
      const old = d.words[key];
      if (!old?.e || old.f !== w.form) {
        d.words[key] = { f: w.form, c: Math.max(old?.c ?? 0, LEARN_THRESHOLD), t: old?.t ?? today(), e: old?.e ?? now };
        delete d.removed[key];
        changed = true;
      }
    }
    if (changed) {
      invalidate(lang);
      dirty.add(lang);
    }
  }
  flushUserWords();
}

/** Quantas vezes a pessoa escreveu `word` logo depois de `prev`. */
export function pairCount(lang: Lang, prev: string | undefined, word: string): number {
  if (!prev) return 0;
  return langData(lang).pairs[`${prev.toLowerCase()} ${word.toLowerCase()}`] ?? 0;
}

/** O que a pessoa costuma escrever depois de `prev` (mais usado primeiro). */
export function nextFromPairs(lang: Lang, prev: string, minCount = LEARN_THRESHOLD): string[] {
  const d = langData(lang);
  // Índice por palavra anterior: antes cada espaço percorria os até 6 mil pares
  let index = pairIndex.get(d);
  if (!index) {
    index = new Map();
    for (const [pair, c] of Object.entries(d.pairs)) {
      const space = pair.indexOf(' ');
      if (space <= 0) continue;
      const a = pair.slice(0, space);
      let list = index.get(a);
      if (!list) index.set(a, (list = []));
      list.push([pair.slice(space + 1), c]);
    }
    pairIndex.set(d, index);
  }
  return (index.get(prev.toLowerCase()) ?? [])
    .filter(([, c]) => c >= minCount)
    .sort((x, y) => y[1] - x[1])
    .map(([key]) => d.words[key]?.f ?? key);
}
