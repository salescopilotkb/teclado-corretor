/**
 * Motor de palavras do teclado (português, inglês e espanhol).
 *
 *  - suggest(): completa a palavra, corrige erro de digitação e devolve o
 *    acento ("voce" → "você") para a barra de sugestões, levando em conta o
 *    histórico e o contexto da frase (janela expandida, n-gramas e concordância),
 *    e diz se dá para corrigir sozinho;
 *  - predictNext(): as próximas palavras prováveis, logo depois do espaço,
 *    combinando bigramas e predições contextuais da oração;
 *  - nextLetterLogProb(): chance de cada letra ser a próxima da palavra — é o
 *    que deixa a "área invisível" da tecla provável maior (ver keyResolver).
 *
 * Suporta:
 *  - Palavras da própria pessoa (userWords): gírias e apelidos usados com
 *    frequência viram corretos e passam a ser sugeridos ("Lindeusa");
 *  - Acento pelo contexto em palavras que existem com e sem acento ("o pao" → "pão",
 *    "onde esta" → "está");
 *  - Flexões do português geradas por regra (morphPt): verbos conjugados, plural,
 *    feminino, diminutivo ("comprassemos" → "comprássemos"), sem lista gravada;
 *  - Palavras coladas: as frases conhecidas são corrigidas sozinhas ("bomdia" →
 *    "bom dia"); as outras separações ("parada" → "para da") só aparecem como
 *    opção, sem trocar a palavra;
 *  - Tolerância estendida a palavras muito erradas (busca fonética e teclado);
 *  - Nomes próprios populares (Brasil, EUA e hispânicos) e marcas famosas, nos 3 idiomas;
 *  - Palavras coladas e expressões comuns também em inglês e espanhol;
 *  - Capitalização estrita da palavra "Deus" sempre com 'D' maiúsculo.
 *
 * Memória (o teclado do iPhone tem ~60–70 MB para tudo): só o idioma em uso fica
 * montado; as listas dos outros nem são carregadas (lexiconData). Os bigramas não
 * viram tabelas: ficam no texto original e cada linha é lida na hora (busca binária).
 *
 * Velocidade: nada aqui percorre o dicionário inteiro por tecla. Completar usa a
 * faixa ordenada (com cache por começo), a busca ampla usa um índice por letra
 * inicial e tamanho, e a distância usa uma tabela de custos pronta.
 *
 * Tudo roda no próprio aparelho, sem internet. Segue o idioma de digitação.
 */
import { getTypingLanguage, onTypingLanguageChange } from '../../i18n';
import type { Lang } from '../../i18n';
import { loadBigramText, loadWords } from './lexiconData';
import { analyzePt, resetMorphPt, verbCompletionsPt } from './morphPt';
import type { MorphLexicon } from './morphPt';
import {
  getProperDisplayForm, own,
  getCollocationBoost,
  getContextualNextPredictions,
  properEntriesFor,
  splitPhrasesFor,
} from './properNouns';
import { SUPPLEMENT_BY_LANG } from './supplementWords';
import { isSystemName, systemLexiconVersion, systemNameByKey, systemNames } from './systemLexicon';
import { isElongated, isLearned, LEARN_THRESHOLD, learnedForm, learnedWords, nextFromPairs, pairCount, userCount, userWordsVersion } from './userWords';

const ACCENT_MAP: Record<string, string> = {
  á: 'a', à: 'a', â: 'a', ã: 'a', ä: 'a',
  é: 'e', è: 'e', ê: 'e', ë: 'e',
  í: 'i', ì: 'i', î: 'i', ï: 'i',
  ó: 'o', ò: 'o', ô: 'o', õ: 'o', ö: 'o',
  ú: 'u', ù: 'u', û: 'u', ü: 'u',
  ç: 'c', ñ: 'n',
};

/** Minúsculas e sem acento: "Você" → "voce" (chave de busca). */
export function toKey(word: string): string {
  // Já está na forma de chave (a maioria das palavras): devolve a mesma string, sem copiar
  let plain = true;
  for (let i = 0; i < word.length; i++) {
    const c = word.charCodeAt(i);
    if ((c >= 65 && c <= 90) || c > 127) {
      plain = false;
      break;
    }
  }
  if (plain) return word;
  const lower = word.toLowerCase();
  let out = '';
  for (let i = 0; i < lower.length; i++) {
    const c = lower[i];
    out += ACCENT_MAP[c] ?? c;
  }
  return out;
}

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/** Teclas vizinhas no QWERTY: trocar por uma delas é o erro mais comum. */
const NEIGHBORS: Record<string, string> = {
  q: 'wa', w: 'qeas', e: 'wrsd', r: 'etdf', t: 'ryfg', y: 'tugh', u: 'yihj', i: 'uojk', o: 'ipkl', p: 'ol',
  a: 'qwsz', s: 'awedxz', d: 'serfcx', f: 'drtgvc', g: 'ftyhbv', h: 'gyujnb', j: 'huikmn', k: 'jiolm', l: 'kop',
  z: 'asx', x: 'zsdc', c: 'xdfv', v: 'cfgb', b: 'vghn', n: 'bhjm', m: 'njk',
};

/**
 * Trocas fonéticas comuns no português (s/c, z/s, j/g, m/n, etc.).
 * Reduzem o custo de substituição para 0.4 para aproximar erros gramaticais e de pronúncia.
 */
const PHONETIC_EQUIVALENTS: Record<string, string> = {
  c: 'sz',
  s: 'cz',
  z: 'sc',
  j: 'g',
  g: 'j',
  m: 'n',
  n: 'm',
  x: 's',
};

/** Alternativas para a letra inicial na busca de palavras muito erradas. */
const INITIAL_ALTERNATIVES: Record<string, string> = {
  c: 'sz',
  s: 'cz',
  z: 'sc',
  g: 'j',
  j: 'g',
  o: 'h',
  h: 'oaei',
  x: 's',
};

/** Posição de cada tecla no teclado (coluna, fileira), com o recuo real das fileiras de baixo. */
const KEY_POS: Record<string, [number, number]> = (() => {
  const out: Record<string, [number, number]> = {};
  ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'].forEach((row, y) => {
    const indent = [0, 0.5, 1.5][y];
    [...row].forEach((c, x) => (out[c] = [x + indent, y]));
  });
  out['ñ'] = [9.5, 1];
  return out;
})();

/**
 * Custo de trocar a letra `a` pela `b` (digitou `a` querendo `b`): o dedo
 * escorregar para o lado na mesma fileira (r↔t) é o erro mais comum;
 * trocas fonéticas (c↔s, z↔s, j↔g) têm custo bem reduzido (0.4).
 */
function substitutionCostIn(lang: Lang, a: string, b: string): number {
  if (a === b) return 0;
  if (lang === 'pt' && PHONETIC_EQUIVALENTS[a]?.includes(b)) {
    return 0.4;
  }
  const pa = KEY_POS[a];
  const pb = KEY_POS[b];
  if (!pa || !pb) return 1.6;
  const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
  if (pa[1] === pb[1] && d <= 1.01) return 0.5;
  return d <= 1.2 ? 0.7 : d <= 2.3 ? 1.2 : 1.6;
}

/**
 * Tabela pronta dos custos (27 × 27: a–z e "outro"), por idioma. A conta de
 * distância roda milhares de vezes por palavra: consultar a tabela é bem mais
 * rápido que refazer a geometria das teclas a cada letra.
 */
const OTHER = 26;
const costTables: Partial<Record<Lang, Float32Array>> = {};
function costTable(lang: Lang): Float32Array {
  let t = costTables[lang];
  if (t) return t;
  t = new Float32Array(27 * 27);
  for (let i = 0; i < 27; i++) {
    for (let j = 0; j < 27; j++) {
      t[i * 27 + j] = i === j ? 0 : i === OTHER || j === OTHER ? 1.6 : substitutionCostIn(lang, ALPHABET[i], ALPHABET[j]);
    }
  }
  costTables[lang] = t;
  return t;
}
const codeIndex = (c: number) => (c >= 97 && c <= 122 ? c - 97 : OTHER);

/** Até esta posição na lista, a palavra entra na busca ampla (as mais usadas). */
const FUZZY_RANK = 22000;
/** Busca ampla só para palavras com pelo menos tantas letras. */
const FUZZY_MIN_LENGTH = 3;
/**
 * Placar da busca ampla: o formato pesa mais que o quanto a palavra é comum.
 */
const FUZZY_FREQ_WEIGHT = 0.2;
const FUZZY_DISTANCE_WEIGHT = 2.4;
/** Folga extra sobre a 2ª opção para a busca ampla corrigir sozinha. */
const FUZZY_MARGIN = 1.4;

/** Linhas da conta de distância, reaproveitadas (a busca roda a cada letra). */
let rowA = new Float32Array(32);
let rowB = new Float32Array(32);
let rowC = new Float32Array(32);
let typedIdx = new Uint8Array(32);

/**
 * Distância entre o que foi digitado e a palavra, pelo teclado (Damerau-
 * Levenshtein com pesos): tecla vizinha 0,5–0,7 (ver substitutionCostIn); letra
 * a mais 1,0 (0,8 se for vizinha da anterior); letra faltando 0,9;
 * duas letras invertidas 0,7.
 */
function keyboardDistance(typed: string, word: string, limit: number): number {
  const n = typed.length;
  const m = word.length;
  if (m + 1 > rowA.length) {
    rowA = new Float32Array(m + 8);
    rowB = new Float32Array(m + 8);
    rowC = new Float32Array(m + 8);
  }
  if (n > typedIdx.length) typedIdx = new Uint8Array(n + 8);
  for (let i = 0; i < n; i++) typedIdx[i] = codeIndex(typed.charCodeAt(i));
  const cost = costTable(currentLexiconLang);
  let prev2 = rowA;
  let prev = rowB;
  let cur = rowC;
  for (let j = 0; j <= m; j++) prev[j] = j * 0.9;
  for (let i = 1; i <= n; i++) {
    const t = typedIdx[i - 1];
    const tPrev = i > 1 ? typedIdx[i - 2] : -1;
    const extra = tPrev >= 0 && cost[t * 27 + tPrev] <= 0.7 ? 0.8 : 1.0;
    const row = t * 27;
    cur[0] = i * 0.9;
    let rowMin = cur[0];
    let wPrev = -1;
    for (let j = 1; j <= m; j++) {
      const w = codeIndex(word.charCodeAt(j - 1));
      // "qu": o "u" esquecido custa pouco
      const missing = w === 20 && wPrev === 16 ? 0.4 : 0.9;
      let v = prev[j] + extra;
      const ins = cur[j - 1] + missing;
      if (ins < v) v = ins;
      const sub = prev[j - 1] + cost[row + w];
      if (sub < v) v = sub;
      if (i > 1 && j > 1 && t === wPrev && tPrev === w && prev2[j - 2] + 0.7 < v) v = prev2[j - 2] + 0.7;
      cur[j] = v;
      if (v < rowMin) rowMin = v;
      wPrev = w;
    }
    if (rowMin > limit) return Infinity;
    const spare = prev2;
    prev2 = prev;
    prev = cur;
    cur = spare;
  }
  return prev[m];
}

/** Erro aceito na busca ampla: ampliado para capturar palavras muito erradas. */
const fuzzyLimit = (length: number) => Math.min(4.2, 1.2 + length * 0.35);

/**
 * Palavras da busca ampla, por letra inicial e em ordem alfabética (montado uma vez, na 1ª
 * busca). `shared[i]` = quantas letras do começo a palavra i tem iguais às da anterior: a
 * conta de distância continua dali, em vez de recomeçar a cada palavra.
 */
interface FuzzyGroup {
  entries: Entry[];
  shared: Uint8Array;
  /** Letras de todas as palavras, uma atrás da outra (a–z = 0–25), e onde cada uma começa. */
  letters: Uint8Array;
  starts: Int32Array;
}
let fuzzyIndexCache: Map<string, FuzzyGroup> | null = null;

function fuzzyIndex(lex: Lexicon): Map<string, FuzzyGroup> {
  if (fuzzyIndexCache) return fuzzyIndexCache;
  const groups = new Map<string, Entry[]>();
  for (const e of lex.sorted) {
    if (e.rank > FUZZY_RANK || !e.key) continue;
    const list = groups.get(e.key[0]);
    if (list) list.push(e);
    else groups.set(e.key[0], [e]);
  }
  const index = new Map<string, FuzzyGroup>();
  groups.forEach((entries, first) => {
    const starts = new Int32Array(entries.length + 1);
    for (let i = 0; i < entries.length; i++) starts[i + 1] = starts[i] + entries[i].key.length;
    const letters = new Uint8Array(starts[entries.length]);
    const shared = new Uint8Array(entries.length);
    for (let i = 0; i < entries.length; i++) {
      const { key } = entries[i];
      const before = i ? entries[i - 1].key : '';
      let same = 0;
      while (same < key.length && same < before.length && key.charCodeAt(same) === before.charCodeAt(same)) same++;
      shared[i] = Math.min(same, 255);
      for (let k = 0; k < key.length; k++) letters[starts[i] + k] = codeIndex(key.charCodeAt(k));
    }
    index.set(first, { entries, shared, letters, starts });
  });
  fuzzyIndexCache = index;
  return index;
}

/** Colunas da conta de distância, uma por letra da palavra do dicionário (reaproveitadas). */
let columns = new Float32Array(0);

/**
 * A mesma conta de `keyboardDistance` (mesmos pesos) para um grupo inteiro em ordem
 * alfabética. Coluna j = a palavra até a letra j contra todo o digitado: palavras com o
 * mesmo começo dividem as colunas, e um começo que já passou do limite elimina de uma vez
 * todas as palavras que começam assim. No iPhone (JS sem JIT) é a diferença entre travar e
 * não travar a tecla seguinte.
 */
function matchGroup(
  group: FuzzyGroup,
  typed: string,
  limit: number,
  minLen: number,
  maxLen: number,
  hits: Array<{ e: Entry; distance: number }>,
): void {
  const n = typed.length;
  const size = n + 1;
  if (columns.length < size * (maxLen + 1)) columns = new Float32Array(size * (maxLen + 4));
  const cols = columns;
  if (n > typedIdx.length) typedIdx = new Uint8Array(n + 8);
  const cost = costTable(currentLexiconLang);
  const codes = typedIdx;
  for (let i = 0; i < n; i++) codes[i] = codeIndex(typed.charCodeAt(i));
  // Letra a mais: 0,8 se for vizinha da anterior (soma fixa por linha)
  const extra = new Float32Array(size);
  cols[0] = 0;
  for (let i = 1; i <= n; i++) {
    extra[i] = i > 1 && cost[codes[i - 1] * 27 + codes[i - 2]] <= 0.7 ? 0.8 : 1.0;
    cols[i] = i * 0.9;
  }
  const { entries, shared, letters, starts } = group;
  /** Até que coluna a conta da palavra anterior ainda vale. */
  let valid = 0;
  for (let w = 0; w < entries.length; w++) {
    if (shared[w] < valid) valid = shared[w];
    const at = starts[w];
    const m = starts[w + 1] - at;
    if (m < minLen || m > maxLen) continue;
    let j = valid + 1;
    let dead = 0;
    for (; j <= m; j++) {
      const c = letters[at + j - 1];
      const before = j > 1 ? letters[at + j - 2] : -1;
      // "qu": o "u" esquecido custa pouco
      const missing = c === 20 && before === 16 ? 0.4 : 0.9;
      const cur = j * size;
      const prev = cur - size;
      const prev2 = prev - size;
      let min = j * 0.9;
      cols[cur] = min;
      for (let i = 1; i <= n; i++) {
        const t = codes[i - 1];
        let v = cols[prev + i - 1] + cost[t * 27 + c];
        const drop = cols[cur + i - 1] + extra[i];
        if (drop < v) v = drop;
        const miss = cols[prev + i] + missing;
        if (miss < v) v = miss;
        if (t === before && i > 1 && codes[i - 2] === c) {
          const swap = cols[prev2 + i - 2] + 0.7;
          if (swap < v) v = swap;
        }
        cols[cur + i] = v;
        if (v < min) min = v;
      }
      if (min > limit) {
        dead = j;
        break;
      }
    }
    if (dead) {
      // As colunas até aqui valem; quem começa com estas mesmas letras também passou do limite
      valid = dead;
      while (w + 1 < entries.length && shared[w + 1] >= dead) w++;
      continue;
    }
    valid = m;
    const distance = cols[m * size + n];
    if (distance <= limit) hits.push({ e: entries[w], distance });
  }
}

/** Última busca ampla (a mesma palavra é consultada várias vezes: barra, espaço...). */
let fuzzyCache: { lang: Lang; key: string; hits: Array<{ e: Entry; distance: number }> } | null = null;

/** Palavras parecidas pelo teclado e fonética: mesmo começo, tecla vizinha, fonética ou inversão inicial. */
function fuzzyMatches(lex: Lexicon, key: string): Array<{ e: Entry; distance: number }> {
  if (fuzzyCache && fuzzyCache.lang === currentLexiconLang && fuzzyCache.key === key) return fuzzyCache.hits;
  const limit = fuzzyLimit(key.length);
  const index = fuzzyIndex(lex);
  const hits: Array<{ e: Entry; distance: number }> = [];
  const triedFirst = new Set<string>();

  const candidatesFirst = [
    key[0],
    ...(NEIGHBORS[key[0]] ?? ''),
    ...(currentLexiconLang === 'pt' ? (INITIAL_ALTERNATIVES[key[0]] ?? '') : ''),
    ...(key.length >= 2 ? [key[1]] : []),
  ];

  const maxLenDiff = key.length >= 6 ? 3 : 2;
  // Cada letra/tecla a menos ou a mais custa ≥ 0,4: tamanhos longe demais nem entram
  const minLen = Math.max(1, key.length - maxLenDiff);
  const maxLen = key.length + maxLenDiff;

  for (const first of candidatesFirst) {
    if (!first || triedFirst.has(first)) continue;
    triedFirst.add(first);
    const group = index.get(first);
    if (group) matchGroup(group, key, limit, minLen, maxLen, hits);
  }
  fuzzyCache = { lang: currentLexiconLang, key, hits };
  return hits;
}

/** Palavras que nunca aparecem como sugestão (continuam contando para a "tecla invisível"). */
const NEVER_SUGGEST_BY_LANG: Record<Lang, Set<string>> = {
  pt: new Set([
    'porra', 'caralho', 'merda', 'puta', 'puto', 'foda', 'foder', 'fodido', 'fodeu', 'cacete', 'buceta',
    'viado', 'bosta', 'piroca', 'cu', 'xoxota', 'vagabunda',
  ]),
  en: new Set([
    'fuck', 'fucking', 'fucked', 'fucker', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'bastard',
    'cunt', 'nigger', 'nigga', 'motherfucker', 'whore', 'slut', 'cock', 'tits',
  ]),
  es: new Set([
    'mierda', 'puta', 'puto', 'coño', 'joder', 'cabron', 'cabrón', 'carajo', 'verga', 'pendejo',
    'pendeja', 'culiao', 'chingar', 'chingada', 'marica', 'maricon', 'maricón', 'zorra', 'culo',
  ]),
};

/** Abreviações de conversa → palavra completa (aparece como 1ª sugestão). */
const ABBREVIATIONS_BY_LANG: Record<Lang, Record<string, string>> = {
  pt: {
    vc: 'você', vcs: 'vocês', tb: 'também', tbm: 'também', obg: 'obrigado', obgd: 'obrigado',
    pq: 'porque', q: 'que', blz: 'beleza', msg: 'mensagem', td: 'tudo', hj: 'hoje', cmg: 'comigo',
    ctg: 'contigo', mt: 'muito', mto: 'muito', dps: 'depois', vdd: 'verdade', fds: 'fim de semana',
    qdo: 'quando', qnd: 'quando', tmj: 'tamo junto', pfv: 'por favor', pf: 'por favor', add: 'adicionar',
    vlw: 'valeu', ctz: 'certeza', bj: 'beijo', bjs: 'beijos', abs: 'abraços', qto: 'quanto', sdds: 'saudades',
    mds: 'meu deus', cel: 'celular', tel: 'telefone', whats: 'WhatsApp', zap: 'WhatsApp', orc: 'orçamento',
  },
  en: {
    u: 'you', ur: 'your', pls: 'please', plz: 'please', thx: 'thanks', ty: 'thank you',
    idk: "i don't know", tbh: 'to be honest', btw: 'by the way', omg: 'oh my god',
    imo: 'in my opinion', brb: 'be right back', bc: 'because', cuz: 'because',
    msg: 'message', pic: 'picture', np: 'no problem', yw: "you're welcome",
    asap: 'as soon as possible', tmrw: 'tomorrow',
  },
  es: {
    q: 'que', k: 'que', pq: 'porque', pk: 'porque', xq: 'porque', tmb: 'también', tb: 'también',
    tbien: 'también', xfa: 'por favor', porfa: 'por favor', pf: 'por favor', msg: 'mensaje',
    msj: 'mensaje', bno: 'bueno', dnd: 'donde', vdd: 'verdad', grax: 'gracias', grx: 'gracias',
    ola: 'hola', ntp: 'no te preocupes', tqm: 'te quiero mucho', dsp: 'después', bss: 'besos', tel: 'teléfono',
    cel: 'celular', whats: 'WhatsApp',
  },
};

/**
 * Como a palavra aparece na tela.
 * Inclui formas de nomes próprios, marcas e Deus maiúsculo.
 */
const DISPLAY_FORMS: Partial<Record<Lang, Record<string, string>>> = {
  en: {
    i: 'I', im: "I'm", ive: "I've", dont: "don't", doesnt: "doesn't", didnt: "didn't", cant: "can't",
    couldnt: "couldn't", wouldnt: "wouldn't", shouldnt: "shouldn't", isnt: "isn't", arent: "aren't",
    wasnt: "wasn't", werent: "weren't", wont: "won't", havent: "haven't", hasnt: "hasn't", hadnt: "hadn't",
    youre: "you're", youve: "you've", youll: "you'll", theyre: "they're", theyve: "they've", weve: "we've",
    thats: "that's", whats: "what's", theres: "there's", hes: "he's", shes: "she's", aint: "ain't",
  },
};

const displayForm = (word: string): string => {
  const proper = getProperDisplayForm(currentLexiconLang, word);
  if (proper) return proper;
  const fixed = own(DISPLAY_FORMS[currentLexiconLang], word);
  if (fixed) return fixed;
  // Palavra aprendida que a pessoa escreve com maiúscula (apelido, nome): "Lindeusa"
  const learned = learnedForm(currentLexiconLang, word);
  if (learned && learned.toLowerCase() === word.toLowerCase() && learned !== learned.toLowerCase()) return learned;
  // Nome da agenda do iPhone, como está lá ("Lindeusa", "Cícero"). Só o que não é palavra
  // comum: um contato "Corretor Paulo" punha maiúscula em "corretor" (e "Com", "Tudo"...)
  // em todo texto. Nomes comuns (João, Maria) já vêm da lista de nomes próprios
  const contact = systemNameByKey(toKey(word));
  if (!contact || contact.toLowerCase() !== word.toLowerCase()) return word;
  const rank = lexicon ? rankIn(lexicon, word) : undefined;
  return rank !== undefined && rank < CONTACT_FORM_MIN_RANK ? word : contact;
};

/**
 * Palavra do dicionário mais rara que isto e que está na agenda é quase sempre nome
 * ("cícero", "renata"): fica como na agenda. As comuns ("corretor", "imóveis") nunca.
 */
const CONTACT_FORM_MIN_RANK = 20000;

/** Chave da tabela de seguintes: "don't" está lá como "dont". */
const bigramKey = (word: string) => (currentLexiconLang === 'en' ? word.replace(/['’]/g, '') : word);

interface Entry {
  word: string;
  key: string;
  rank: number;
  /** Outra forma com a mesma chave ("e" → "é" → "e"), menos usada. Lista ligada: sem um array por chave. */
  next?: Entry;
}

interface Lexicon {
  lang: Lang;
  /** Entradas em ordem alfabética da chave. */
  sorted: Entry[];
  /** Soma acumulada dos pesos na ordem de `sorted` (para somar faixas em O(1)). */
  cumulative: Float64Array;
  /** Chave → forma mais usada (as outras seguem em `next`). Ex.: "e" → "é" → "e". */
  byKey: Map<string, Entry>;
}

const weightOf = (rank: number) => 1 / (rank + 50);

let currentLexiconLang: Lang = 'pt';
let lexicon: Lexicon | null = null;

/** Formas reais com a chave (mais usada primeiro), ou undefined. Só cria o array quando acha. */
function formsOf(lex: Lexicon, key: string): Entry[] | undefined {
  let e = lex.byKey.get(key);
  if (!e) return undefined;
  const out: Entry[] = [];
  while (e) {
    out.push(e);
    e = e.next;
  }
  return out;
}

/** Posição da palavra exata (minúsculas ou como está na lista). */
function rankIn(lex: Lexicon, word: string): number | undefined {
  const lower = word.toLowerCase();
  for (let e = lex.byKey.get(toKey(word)); e; e = e.next) {
    if (e.word === word || e.word === lower || e.word.toLowerCase() === lower) return e.rank;
  }
  return undefined;
}

/** O que as regras de flexão (morphPt) consultam. */
const morphLexicon: MorphLexicon = {
  rankOf: word => (lexicon ? rankIn(lexicon, word) : undefined),
  formsOf: key => (lexicon ? formsOf(lexicon, key) : undefined),
};

/** Posição das palavras de venda (supplementWords): comuns, mas não tanto quanto "que". */
const SUPPLEMENT_RANK = 6000;

/** Quantas palavras cada fatia da montagem lê (ver prepareLexicon): alguns milésimos por fatia. */
const BUILD_SLICE = 1500;

/**
 * Monta o dicionário em fatias (cada `yield` é um ponto de parada). Quem tem pressa roda
 * tudo de uma vez (buildLexicon); ao abrir o teclado, as fatias dão lugar aos toques.
 */
function* createLexicon(target: Lang): Generator<void, Lexicon, void> {
  const list = loadWords(target).split(' ');
  const byKey = new Map<string, Entry>();
  const entries: Entry[] = [];
  /** Acrescenta a forma no fim da lista da chave (as formas chegam da mais para a menos usada). */
  const addForm = (word: string, rank: number, maxRatio: number | null): void => {
    const key = toKey(word);
    const head = byKey.get(key);
    const entry: Entry = { word, key, rank };
    if (!head) {
      byKey.set(key, entry);
      entries.push(entry);
      return;
    }
    if (maxRatio !== null && rank > maxRatio * (head.rank + 20)) return;
    const lower = word.toLowerCase();
    let last = head;
    for (let e: Entry | undefined = head; e; e = e.next) {
      if (e.word.toLowerCase() === lower) return;
      last = e;
    }
    last.next = entry;
    entries.push(entry);
  };
  yield;
  for (let rank = 0; rank < list.length; rank++) {
    addForm(list[rank], rank, 15);
    if (rank % BUILD_SLICE === BUILD_SLICE - 1) yield;
  }

  // Injeta marcas famosas, nomes populares e termos sagrados com alta relevância (nos 3 idiomas)
  const properEntries: string[] = properEntriesFor(target);
  for (let i = 0; i < properEntries.length; i++) addForm(properEntries[i], 600 + (i % 800), null);

  // Palavras de venda que as listas de frequência não têm (boleto, parcelamento...)
  for (const word of SUPPLEMENT_BY_LANG[target].split(' ')) if (word) addForm(word, SUPPLEMENT_RANK, null);

  // Em ordem alfabética, uma letra inicial por vez (ordenar tudo junto travava uma fatia só)
  const byFirst = new Map<number, Entry[]>();
  for (const e of entries) {
    const first = e.key ? e.key.charCodeAt(0) : -1;
    const group = byFirst.get(first);
    if (group) group.push(e);
    else byFirst.set(first, [e]);
  }
  yield;
  const sorted: Entry[] = [];
  for (const first of [...byFirst.keys()].sort((a, b) => a - b)) {
    const group = byFirst.get(first)!.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : a.rank - b.rank));
    for (const e of group) sorted.push(e);
    yield;
  }
  const cumulative = new Float64Array(sorted.length + 1);
  for (let i = 0; i < sorted.length; i++) cumulative[i + 1] = cumulative[i] + weightOf(sorted[i].rank);
  return { lang: target, sorted, cumulative, byKey };
}

/** Esquece os índices montados para o dicionário anterior. */
function resetIndexes() {
  fuzzyIndexCache = null;
  fuzzyCache = null;
  topCache.clear();
  letterCache = null;
  suggestMemo = null;
  knownCache.clear();
  resetMorphPt();
}

/** Monta o índice para o idioma pedido (padrão: o de digitação, que é o idioma do app). */
export function buildLexicon(targetLang?: Lang): void {
  const target = targetLang ?? getTypingLanguage();
  currentLexiconLang = target;
  if (lexicon && lexicon.lang === target) return;
  if (building?.lang !== target) startBuild(target);
  while (building) stepBuild();
}

/** Montagem em andamento (em fatias). */
let building: { lang: Lang; steps: Generator<void, Lexicon, void> } | null = null;

function startBuild(target: Lang): void {
  // Só o idioma em uso fica na memória: o anterior sai junto com os índices dele
  lexicon = null;
  resetIndexes();
  if (bigramIndex && bigramIndex.lang !== target) bigramIndex = null;
  building = { lang: target, steps: createLexicon(target) };
}

function stepBuild(): void {
  const step = building?.steps.next();
  if (!step?.done) return;
  lexicon = step.value;
  building = null;
}

/**
 * Ao abrir o teclado: monta o dicionário aos poucos, entre um toque e outro. Antes a
 * montagem inteira segurava o JS, e as primeiras letras esperavam por ela (no iPhone, onde
 * o JS roda sem JIT, dava para sentir). Enquanto não fica pronto, as letras entram
 * normalmente, só sem sugestões. `onReady` roda no fim; devolve o cancelamento do aviso.
 */
export function prepareLexicon(onReady: () => void): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const target = getTypingLanguage();
  currentLexiconLang = target;
  if (!(lexicon && lexicon.lang === target) && building?.lang !== target) startBuild(target);
  const tick = () => {
    if (cancelled) return;
    if (!building) {
      onReady();
      return;
    }
    stepBuild();
    timer = setTimeout(tick, 0);
  };
  timer = setTimeout(tick, 0);
  return () => {
    cancelled = true;
    if (timer) clearTimeout(timer);
  };
}

/** Deixa pronta a lista da busca ampla (a 1ª palavra errada não espera por ela). */
export function warmLexicon(): void {
  if (lexicon) fuzzyIndex(lexicon);
}

// Troca o dicionário junto com o idioma de digitação (mercado novo ou espaço segurado)
onTypingLanguageChange(lang => {
  buildLexicon(lang);
});

function ensureLexicon(): Lexicon | null {
  const desired = getTypingLanguage();
  // Ainda montando, em fatias: segue sem dicionário (não segura a tecla para terminar)
  if (building?.lang === desired) return null;
  if (!lexicon || lexicon.lang !== desired) {
    buildLexicon(desired);
  }
  return lexicon;
}

export const isLexiconReady = () => lexicon !== null;

/** Primeira posição em `sorted` cuja chave é >= `key`. */
function lowerBound(sorted: Entry[], key: string): number {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid].key < key) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Faixa [início, fim) das palavras que começam com `prefix` (chave). */
function prefixRange(lex: Lexicon, prefix: string): [number, number] {
  // '￿' escrito como escape: o caractere invisível já se perdeu uma vez ao salvar
  // o arquivo, e aí nenhuma palavra "começava com" o digitado (sem completar nem tecla provável)
  return [lowerBound(lex.sorted, prefix), lowerBound(lex.sorted, prefix + '￿')];
}

function rangeWeight(lex: Lexicon, [start, end]: [number, number]): number {
  return lex.cumulative[end] - lex.cumulative[start];
}

/** Último prefixo consultado pela "tecla invisível" (cada toque pergunta por várias letras). */
let letterCache: { prefix: string; total: number } | null = null;

/**
 * log P(próxima letra = `letter` | palavra começa com `prefix`), suavizado.
 * Devolve null quando o dicionário não sabe nada sobre o prefixo.
 * Roda no toque: nunca monta o dicionário aqui (se ainda não está pronto, só a geometria vale).
 */
export function nextLetterLogProb(prefix: string, letter: string): number | null {
  const lex = lexicon;
  if (!lex) return null;
  const p = toKey(prefix);
  let total: number;
  if (letterCache && letterCache.prefix === p) total = letterCache.total;
  else {
    total = rangeWeight(lex, prefixRange(lex, p));
    letterCache = { prefix: p, total };
  }
  if (total <= 0) return null;
  const hit = rangeWeight(lex, prefixRange(lex, p + toKey(letter)));
  const smoothing = 0.003;
  return Math.log((hit + smoothing * total) / (total * (1 + ALPHABET.length * smoothing)));
}

/**
 * Teclado novo do iPhone (teste): as chaves do dicionário em uso, na ordem, com a posição de
 * cada palavra ("chave\trank" por linha). As teclas nativas fazem a mesma conta do
 * nextLetterLogProb com isto (ios/CorretorKeyboardExtension/NativeKeys/KeyconKeyLexicon.swift).
 */
export function lexiconSnapshot(lang: Lang): { lang: Lang; text: string } | null {
  const lex = lexicon;
  // Ainda montando, ou o do idioma anterior: nada (tenta de novo depois)
  if (!lex || lex.lang !== lang || building) return null;
  const lines = new Array<string>(lex.sorted.length);
  for (let i = 0; i < lex.sorted.length; i++) lines[i] = `${lex.sorted[i].key}\t${lex.sorted[i].rank}`;
  return { lang: lex.lang, text: lines.join('\n') };
}

/** Palavra conhecida do jeito que foi digitada (ignorando maiúsculas)? */
export function isKnownWord(word: string): boolean {
  const lex = ensureLexicon();
  return !!lex && isKnown(lex, word);
}

/** Palavras do dicionário de cada idioma, em minúsculas (montado só quando alguém pergunta). */
const dictionarySets: Partial<Record<Lang, Set<string>>> = {};

/**
 * A palavra está no dicionário do idioma (e não só no "Meu dicionário" da pessoa)?
 * Não mexe no idioma que o teclado está usando.
 */
export function isDictionaryWord(lang: Lang, word: string): boolean {
  if (lexicon && lexicon.lang === lang) return rankIn(lexicon, word) !== undefined;
  let set = dictionarySets[lang];
  if (!set) {
    set = new Set(loadWords(lang).split(' ').map(w => w.toLowerCase()));
    dictionarySets[lang] = set;
  }
  return set.has(word.toLowerCase());
}

/** Resultado de isKnown por palavra (as regras de flexão custam algumas dezenas de comparações). */
const knownCache = new Map<string, boolean>();

/**
 * No dicionário, uma flexão dele escrita certa ("comprássemos", "vendedoras"), ou uma
 * palavra que a pessoa já usou o bastante (gíria, apelido, nome de produto).
 */
function isKnown(lex: Lexicon, word: string): boolean {
  if (rankIn(lex, word) !== undefined) return true;
  const lower = word.toLowerCase();
  if (isLearned(lex.lang, lower) || isSystemName(lower)) return true;
  if (lex.lang !== 'pt') return false;
  let known = knownCache.get(lower);
  if (known === undefined) {
    // Flexão certa, desde que o dicionário não tenha a mesma palavra com acento
    // ("ferias" é de "ferir", mas quem digita quer "férias")
    known = !lex.byKey.has(toKey(lower)) && analyzePt(morphLexicon, lower)?.form === lower;
    if (knownCache.size > 2000) knownCache.clear();
    knownCache.set(lower, known);
  }
  return known;
}

/** Mantém o jeito que a pessoa escreveu, preservando marcas e nomes próprios. */
function matchCase(typed: string, suggestion: string): string {
  // Nomes com capitalização específica
  const proper = getProperDisplayForm(currentLexiconLang, suggestion);
  if (proper) return proper;

  // Aprendida com maiúscula ("Lindeusa"): sempre como a pessoa escreve
  const learned = learnedForm(currentLexiconLang, suggestion);
  if (learned && learned.toLowerCase() === suggestion.toLowerCase() && learned !== learned.toLowerCase()) return learned;

  if (typed.length > 1 && typed === typed.toUpperCase() && typed !== typed.toLowerCase()) {
    return suggestion.toUpperCase();
  }
  if (typed[0] && typed[0] !== typed[0].toLowerCase()) {
    return suggestion[0].toUpperCase() + suggestion.slice(1);
  }
  return suggestion;
}

/** Variações a 1 erro de distância (troca, falta, sobra, inversão), com o custo de cada uma. */
function editsOf(key: string): Array<[string, number]> {
  const out: Array<[string, number]> = [];
  for (let i = 0; i <= key.length; i++) {
    const head = key.slice(0, i);
    const tail = key.slice(i);
    if (tail) out.push([head + tail.slice(1), 1.8]); // letra a mais
    if (tail.length > 1) out.push([head + tail[1] + tail[0] + tail.slice(2), 1.2]); // letras invertidas
    for (const c of ALPHABET) {
      if (tail && c !== tail[0]) {
        const near = NEIGHBORS[tail[0]]?.includes(c) || PHONETIC_EQUIVALENTS[tail[0]]?.includes(c);
        out.push([head + c + tail.slice(1), near ? 0.9 : 2.5]); // tecla errada / fonética
      }
      out.push([head + c + tail, 0.9]); // letra faltando
    }
  }
  return out;
}

export interface Suggestions {
  /** O que foi digitado não está no dicionário (mostra a palavra "entre aspas"). */
  unknown: boolean;
  /** Até 3 sugestões, a melhor primeiro, já com maiúsculas como a digitada. */
  words: string[];
  /**
   * Correção que entra sozinha ao apertar espaço ou pontuação (é a 1ª de
   * `words`), ou null quando não há certeza suficiente.
   */
  autocorrect: string | null;
  /**
   * A palavra parece duas coladas ("parada" → "para da"): vai à esquerda da barra
   * como opção, e a digitada continua sendo a certa. Nunca entra sozinha (só as
   * frases conhecidas, como "bomdia", que vêm em `autocorrect`).
   */
  split: string | null;
  /**
   * Resultado rápido (sem a busca ampla) que a busca ampla ainda pode mudar: quem
   * mostra a barra pede a versão completa depois, sem segurar a próxima tecla.
   */
  partial?: boolean;
}

type Kind = 'abbr' | 'accent' | 'complete' | 'fix' | 'fuzzy';

interface Candidate {
  word: string;
  score: number;
  kind: Kind;
  /** Quanto a palavra anterior "pede" esta (0 = nada). */
  context: number;
  /** Posição na lista de frequência das formas geradas por regra (morphPt), que não estão na lista. */
  morphRank?: number;
}

/** Peso da frase: cada ponto de força (1–9) da palavra anterior vale isto no placar. */
const CONTEXT_WEIGHT = 0.50;
/** Vantagem mínima da melhor correção sobre a 2ª para corrigir sozinha. */
const AUTOCORRECT_MARGIN = 0.6;

const ONLY_LETTERS = /^[a-zà-öø-ÿ]+(?:-[a-zà-öø-ÿ]+)*$/i;

/** Até esta posição na lista de frequência, a palavra é comum o bastante para corrigir sozinha. */
const COMMON_RANK = 3500;

// ── Bigramas: lidos direto do texto, linha a linha ─────────────────────────

interface BigramIndex {
  lang: Lang;
  text: string;
  /** Onde começa cada linha (as linhas estão em ordem alfabética da 1ª palavra). */
  starts: Int32Array;
  /** Linhas já lidas (as palavras da frase se repetem muito). */
  parsed: Map<string, Map<string, number> | null>;
}

let bigramIndex: BigramIndex | null = null;
const PARSED_MAX = 600;

function loadBigramIndex(): BigramIndex {
  if (bigramIndex && bigramIndex.lang === currentLexiconLang) return bigramIndex;
  const text = loadBigramText(currentLexiconLang);
  let count = 1;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) count++;
  const starts = new Int32Array(count);
  let n = 0;
  starts[n++] = 0;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts[n++] = i + 1;
  bigramIndex = { lang: currentLexiconLang, text, starts, parsed: new Map() };
  return bigramIndex;
}

/** Compara `word` com a 1ª palavra da linha que começa em `at` (sem copiar texto). */
function compareLineKey(text: string, at: number, word: string): number {
  for (let i = 0; ; i++) {
    const c = text.charCodeAt(at + i);
    const lineEnded = c === 9 || c === 10 || c === 13 || Number.isNaN(c);
    if (i === word.length) return lineEnded ? 0 : -1;
    if (lineEnded) return 1;
    const w = word.charCodeAt(i);
    if (w !== c) return w < c ? -1 : 1;
  }
}

/** Posição do texto onde começam as seguintes de `word` (depois do TAB), ou -1. */
function bigramLine(idx: BigramIndex, word: string): number {
  let lo = 0;
  let hi = idx.starts.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cmp = compareLineKey(idx.text, idx.starts[mid], word);
    if (cmp === 0) return idx.starts[mid] + word.length + 1;
    if (cmp < 0) hi = mid - 1;
    else lo = mid + 1;
  }
  return -1;
}

/** As palavras que costumam vir depois de `word`, com a força (1–9). */
function nextWordsOf(word: string | undefined): Map<string, number> | null {
  if (!word) return null;
  const idx = loadBigramIndex();
  const cached = idx.parsed.get(word);
  if (cached !== undefined) return cached;
  const at = bigramLine(idx, word);
  let next: Map<string, number> | null = null;
  if (at >= 0) {
    let end = idx.text.indexOf('\n', at);
    if (end < 0) end = idx.text.length;
    next = new Map();
    for (const pair of idx.text.slice(at, end).replace(/\r$/, '').split(' ')) {
      const colon = pair.lastIndexOf(':');
      if (colon > 0) next.set(pair.slice(0, colon), Number(pair.slice(colon + 1)) || 1);
    }
  }
  if (idx.parsed.size > PARSED_MAX) idx.parsed.clear();
  idx.parsed.set(word, next);
  return next;
}

/** A palavra aparece nas frases de exemplo do idioma (é uma palavra "de verdade", não ruído da lista). */
function seenInSentences(word: string): boolean {
  return bigramLine(loadBigramIndex(), word) >= 0;
}

/** Força com que `prev` pede `word` (0 quando não há registro). */
function contextStrength(prev: string | undefined, word: string): number {
  if (!prev) return 0;
  return nextWordsOf(prev)?.get(word) ?? 0;
}

/**
 * Peso das palavras mais para trás na mensagem ("vou *ao* mercado": "vou" também
 * pede "mercado"): 2 posições atrás, 3 e 4. É o "trigrama" possível sem guardar
 * tabelas de três palavras (o que custaria muita memória no iPhone).
 */
const DISTANT_CONTEXT_WEIGHTS = [0.25, 0.12, 0.06];
/** Cada uso da pessoa vale isto (em log): as palavras dela sobem nas sugestões. */
const USER_FREQ_WEIGHT = 0.6;
/** A palavra já apareceu na conversa (nome do cliente, produto): sobe um pouco. */
const RECENT_BOOST = 1.0;
/** A pessoa já escreveu esta sequência (palavra de 2 posições atrás → esta): vale como meio par. */
const USER_SKIP_WEIGHT = 0.5;

/**
 * Contexto da frase para uma candidata: a palavra anterior (dicionário + o jeito
 * da pessoa escrever), as de 2 a 4 posições atrás e o que já foi escrito na conversa.
 */
function phraseContext(
  word: string,
  prev: string | undefined,
  contextWords: string[] | undefined,
  recent: Set<string> | undefined,
): { context: number; bonus: number } {
  const lang = currentLexiconLang;
  const userPairs = Math.min(9, pairCount(lang, prev, word) * 2);
  const context = contextStrength(prev, word) + userPairs;
  const n = contextWords?.length ?? 0;
  let bonus = 0;
  for (let k = 0; k < DISTANT_CONTEXT_WEIGHTS.length && n - 2 - k >= 0; k++) {
    bonus += DISTANT_CONTEXT_WEIGHTS[k] * contextStrength(bigramKey(contextWords![n - 2 - k]), word);
  }
  if (n >= 2) bonus += USER_SKIP_WEIGHT * Math.min(4, pairCount(lang, contextWords![n - 2], word));
  bonus += USER_FREQ_WEIGHT * Math.log1p(userCount(lang, word));
  if (recent?.has(word)) bonus += RECENT_BOOST;
  return { context, bonus };
}

/** Uma parte de uma palavra colada: palavra do dicionário ou da pessoa, com a posição de uso. */
interface SplitPart {
  word: string;
  rank: number;
}

/** Palavras da pessoa por chave sem acento, refeitas só quando o "Meu dicionário" muda. */
let learnedPartsCache: { lang: Lang; version: number; map: Map<string, SplitPart> } | null = null;

/** Posição equivalente de um nome da agenda (como uma palavra da pessoa usada umas vezes). */
const CONTACT_RANK = 1500;

/** Posição equivalente de uma palavra da pessoa: mais usada = mais comum (como em learnedFreq). */
const learnedRank = (count: number) => Math.max(30, Math.round(4000 / Math.max(1, count)));

function learnedPart(key: string): SplitPart | undefined {
  const lang = currentLexiconLang;
  const version = userWordsVersion() * 1000 + systemLexiconVersion();
  if (!learnedPartsCache || learnedPartsCache.lang !== lang || learnedPartsCache.version !== version) {
    const map = new Map<string, SplitPart>();
    for (const name of systemNames()) {
      const k = toKey(name);
      if (!map.has(k)) map.set(k, { word: name, rank: CONTACT_RANK });
    }
    for (const l of learnedWords(lang)) map.set(l.k, { word: l.form, rank: learnedRank(l.count) });
    learnedPartsCache = { lang, version, map };
  }
  return learnedPartsCache.map.get(key);
}

/**
 * A parte existe como está? Primeiro o dicionário, depois as palavras da pessoa
 * ("obrigadolindeusa" → "obrigado Lindeusa"). Partes de 1 ou 2 letras só as da lista do idioma.
 */
function exactPart(lex: Lexicon, key: string, typed?: string): SplitPart | undefined {
  if (key.length === 1 && !(VALID_1_LETTER[currentLexiconLang] ?? VALID_1_LETTER.pt).has(key)) return undefined;
  if (key.length === 2 && !(VALID_2_LETTER[currentLexiconLang] ?? VALID_2_LETTER.pt).has(key)) return undefined;
  let e = lex.byKey.get(key);
  // A pessoa pôs o acento ("àsdez", "quedá"): vale a forma dela, não a mais comum
  if (e && typed && typed !== key) {
    for (let f: Entry | undefined = e; f; f = f.next) {
      if (f.word === typed) {
        e = f;
        break;
      }
    }
  }
  if (e) {
    // Palavra que a pessoa usa vale como uma comum ("pastel" é rara na língua, não para quem vende pastel)
    const uses = userCount(currentLexiconLang, e.word);
    let rank = uses >= LEARN_THRESHOLD ? Math.min(e.rank, learnedRank(uses)) : e.rank;
    // Nome da agenda também ("João" é raro na língua, não para quem tem um João nos contatos)
    if (isSystemName(e.word)) rank = Math.min(rank, CONTACT_RANK);
    return { word: displayForm(e.word), rank };
  }
  return key.length >= 3 ? learnedPart(key) : undefined;
}

/** As palavras que a pessoa usa pesam mais na escolha da separação (até +2). */
const userPartBonus = (word: string) => Math.min(2, USER_FREQ_WEIGHT * Math.log1p(userCount(currentLexiconLang, word.toLowerCase())));

interface SplitCandidate {
  text: string;
  score: number;
  /** Força do par (as duas partes juntas na língua ou no jeito da pessoa escrever). */
  pair?: number;
  /** Posição da parte mais rara. */
  rarest?: number;
  /** Posição da parte curta (até 3 letras) mais rara: "leo" em "cara leo" é raro demais. */
  rarestShort?: number;
  /** Ligação ("de", "no", "seu") + palavra inteira. */
  linked?: boolean;
}

/**
 * Detecta quando duas palavras foram digitadas coladas sem espaço
 * ("bomdia" → "bom dia", "bndia" → "bom dia", "comovai" → "como vai",
 * "deusabencoe" → "Deus abençoe", "chavepix" → "chave Pix", etc.). Com `exact`, também
 * três ("valeapena" → "vale a pena", "riodejaneiro" → "rio de janeiro").
 */
function findSplitWordCandidate(
  lex: Lexicon,
  typed: string,
  prev?: string,
  contextWords?: string[],
  /** Só as partes exatas, sem procurar erro de digitação nelas (palavra que já existe). */
  exact = false,
  /** Para entrar sozinha no espaço: aceita também ligação + palavra rara e "o", "a", "e" na frente. */
  auto = false,
): SplitCandidate | null {
  if (typed.length < 5) return null;
  const key = toKey(typed);
  const lower = typed.toLowerCase();
  // Mesmo tamanho: dá para saber que pedaço digitado corresponde a cada parte
  const slice = (from: number, to?: number) => (lower.length === key.length ? lower.slice(from, to) : undefined);

  // 1. Frases comuns pré-mapeadas
  const common = own(splitPhrasesFor(currentLexiconLang), key);
  if (common) {
    return { text: common, score: 38 };
  }

  // 2. Busca dinâmica por divisão em 2 palavras
  let bestCandidate: SplitCandidate | null = null;
  const n = key.length;

  const links = auto ? own(LINK_WORDS, currentLexiconLang) : undefined;
  for (let i = links ? 1 : 2; i <= n - 2; i++) {
    const p1Key = key.slice(0, i);
    const p2Key = key.slice(i);
    const linked = !!links?.has(p1Key) && p2Key.length >= LINKED_PART_MIN;
    if (i === 1 && !linked) continue;

    // Busca correspondência para a primeira palavra
    let e1 = exactPart(lex, p1Key, slice(0, i));
    // "evocê" é "e você"; "é" só quando a pessoa digitou o acento
    if (e1 && i === 1) e1 = { word: typed[0].toLowerCase(), rank: e1.rank };
    let p1Cost = 0;
    if (!e1 && !exact && p1Key.length >= 3) {
      for (const [cand, cost] of editsOf(p1Key)) {
        const e = lex.byKey.get(cand);
        if (e && e.rank <= 3000) {
          e1 = { word: displayForm(e.word), rank: e.rank };
          p1Cost = cost;
          break;
        }
      }
    }
    if (!e1) continue;

    // Busca correspondência para a segunda palavra
    let e2 = exactPart(lex, p2Key, slice(i));
    let p2Cost = 0;
    if (!e2 && !exact && p2Key.length >= 3) {
      for (const [cand, cost] of editsOf(p2Key)) {
        const e = lex.byKey.get(cand);
        if (e && e.rank <= 3000) {
          e2 = { word: displayForm(e.word), rank: e.rank };
          p2Cost = cost;
          break;
        }
      }
    }
    if (!e2) continue;

    if (e1.rank > 14000 || e2.rank > (linked ? LINKED_MAX_RANK : 14000)) continue;

    const w1 = e1.word.toLowerCase();
    const w2 = e2.word.toLowerCase();
    const bigramStrength = contextStrength(w1, w2) + Math.min(9, pairCount(currentLexiconLang, w1, w2) * 2);
    const contextStrengthW1 = prev ? contextStrength(prev, w1) : 0;
    const collocBoost = contextWords ? getCollocationBoost(currentLexiconLang, contextWords, w1) : 0;

    let score = 22 - Math.log(e1.rank + 10) - Math.log(e2.rank + 10);
    score -= (p1Cost + p2Cost) * 1.8;
    score += bigramStrength * 1.6;
    score += contextStrengthW1 * 0.8;
    score += collocBoost;
    score += userPartBonus(w1) + userPartBonus(w2);

    // Se houve erro nas duas partes e sem bigrama conhecido, descarta
    if (p1Cost > 0 && p2Cost > 0 && bigramStrength === 0) continue;

    if (!bestCandidate || score > bestCandidate.score) {
      const shorts = [e1, e2].filter(e => e.word.length <= 3).map(e => e.rank);
      bestCandidate = {
        text: `${e1.word} ${e2.word}`,
        score,
        pair: bigramStrength,
        rarest: Math.max(e1.rank, e2.rank),
        rarestShort: shorts.length ? Math.max(...shorts) : 0,
        linked,
      };
    }
  }

  // 3. Três palavras exatas ("valeapena", "fimdesemana"), quando duas não bastam
  if (!bestCandidate && exact && n >= 8) bestCandidate = threeWaySplit(lex, key, prev);

  if (bestCandidate && bestCandidate.score >= (bestCandidate.linked ? LINKED_MIN : 5.0)) {
    return bestCandidate;
  }
  return null;
}

/**
 * Palavras de ligação: coladas na frente de uma palavra que existe ("noícone",
 * "seudicionário", "opreço") são quase sempre um espaço que faltou, mesmo quando a
 * segunda é rara. Medido com pares de palavras seguidas de textos reais.
 */
const LINK_WORDS: Partial<Record<Lang, Set<string>>> = {
  pt: new Set(
    ('a o e de do da dos das em no na nos nas ao aos um uma que se com sem por para pra pelo pela mais mas ' +
      'nao eu voce ele ela meu minha seu sua esse essa este esta isso quando muito tem vai vou foi ser ja so me te').split(' '),
  ),
};
/** Tamanho mínimo da palavra depois da ligação. */
const LINKED_PART_MIN = 4;
/** Depois da ligação vale palavra mais rara ("ícone", "cupom"), menos as raríssimas ("pass"). */
const LINKED_MAX_RANK = 20000;
/** Placar mínimo de ligação + palavra rara. */
const LINKED_MIN = 3;

/** Partes comuns o bastante para uma separação em três. */
const THREE_WAY_RANK = 6000;

/** Separação em três palavras exatas, todas comuns; a do meio costuma ser curta ("de", "a"). */
function threeWaySplit(lex: Lexicon, key: string, prev?: string): SplitCandidate | null {
  const n = key.length;
  let best: SplitCandidate | null = null;
  for (let i = 1; i <= n - 2; i++) {
    const a = exactPart(lex, key.slice(0, i));
    if (!a || a.rank > THREE_WAY_RANK) continue;
    for (let j = i + 1; j <= n - 1; j++) {
      const b = exactPart(lex, key.slice(i, j));
      if (!b || b.rank > THREE_WAY_RANK) continue;
      const c = exactPart(lex, key.slice(j));
      if (!c || c.rank > THREE_WAY_RANK) continue;
      const parts = [a, b, c];
      // Duas partes de uma letra ("a e ...") é ruído; terminar em "de", "te" é nome
      // quebrado ("Deusdete" não é "Deus de te"): as frases acabam numa palavra cheia
      if (parts.filter(p => p.word.length === 1).length > 1 || c.word.length < 3) continue;
      const words = parts.map(p => p.word.toLowerCase());
      // Pelo menos um par que a língua usa ("vale a", "rio de", "fim de")
      const pair = contextStrength(words[0], words[1]) + contextStrength(words[1], words[2]);
      if (!pair) continue;
      let score = 26 - parts.reduce((sum, p) => sum + Math.log(p.rank + 10), 0);
      score += pair * 1.6 + (prev ? contextStrength(prev, words[0]) * 0.8 : 0);
      score += words.reduce((sum, w) => sum + userPartBonus(w), 0);
      if (!best || score > best.score) {
        const shorts = parts.filter(p => p.word.length <= 3).map(p => p.rank);
        best = {
          text: parts.map(p => p.word).join(' '),
          score,
          pair,
          rarest: Math.max(...parts.map(p => p.rank)),
          rarestShort: shorts.length ? Math.max(...shorts) : 0,
        };
      }
    }
  }
  return best;
}

/** Palavras de 1 letra que valem como parte de uma separação. */
const VALID_1_LETTER: Partial<Record<Lang, Set<string>>> & { pt: Set<string> } = {
  pt: new Set(['a', 'e', 'o']),
  en: new Set(['a', 'i']),
  es: new Set(['a', 'e', 'o', 'y']),
};

/** Palavras de 2 letras que valem como parte de uma separação, por idioma. */
const VALID_2_LETTER: Partial<Record<Lang, Set<string>>> & { pt: Set<string> } = {
  pt: new Set(['de', 'em', 'se', 'me', 'te', 'eu', 'tu', 'na', 'no', 'um', 'ja', 'so', 'la', 'da', 'do', 'ou', 'ir', 'vi', 'va', 'as', 'os', 'ao', 'oi']),
  en: new Set(['of', 'to', 'in', 'is', 'it', 'on', 'at', 'be', 'by', 'do', 'go', 'he', 'if', 'me', 'my', 'no', 'or', 'so', 'up', 'us', 'we', 'an', 'am', 'as']),
  es: new Set(['de', 'en', 'el', 'la', 'lo', 'me', 'te', 'se', 'mi', 'tu', 'su', 'un', 'ya', 'no', 'si', 'yo', 'va', 've', 'da', 'le', 'al', 'es', 'ha']),
};

/** Palavra aprendida vale como uma do dicionário: mais usada = mais comum. */
const learnedFreq = (count: number) => Math.log(weightOf(Math.max(30, 4000 / count)));

/**
 * Palavras coladas: a separação vai à esquerda da barra, sem trocar a palavra
 * sozinha. Se a digitada já é uma palavra ("parada", "sutilmente"), só mostra a
 * separação quando ela é bem provável (placar mais alto).
 */
function splitSuggestion(
  lex: Lexicon,
  typed: string,
  known: boolean,
  prev?: string,
  contextWords?: string[],
): string | null {
  if (toKey(typed).length < 5 || isLearned(currentLexiconLang, typed) || isSystemName(typed)) return null;
  const curated = own(splitPhrasesFor(currentLexiconLang), toKey(typed));
  if (curated) return curated;
  // Maiúscula no meio da frase é nome ("Kaique" não é "Kai que")
  if (prev && prev !== '^' && MID_SENTENCE_NAME.test(typed)) return null;
  // Inglês e espanhol: além das conhecidas, só separa palavra que não existe
  if (currentLexiconLang !== 'pt' && known) return null;
  const cand = findSplitWordCandidate(lex, typed, prev, contextWords, known);
  if (!cand || cand.score < (known ? KNOWN_SPLIT_MIN_SCORE : 5)) return null;
  if (known && !knownSplitOk(lex, typed, cand)) return null;
  return matchCase(typed, cand.text);
}

/**
 * Palavra que existe só ganha a separação na barra quando as partes são uma frase
 * conhecida, a palavra é rara e a última parte não é só a terminação ("denovo" →
 * "de novo"). Comum e certa ("obrigado", "cuidado", "assim") não mostra "obriga do",
 * "cuida do", "as sim".
 */
function knownSplitOk(lex: Lexicon, typed: string, cand: SplitCandidate): boolean {
  // Em três ("violento" → "vi o lento") ou sem o acento digitado ("voltarão" → "voltar ao"): não
  if (!cand.pair || cand.text.split(' ').length > 2) return false;
  if (/[^\x00-\x7f]/.test(typed) && cand.text.replace(' ', '').toLowerCase() !== typed.toLowerCase()) return false;
  if ((rankIn(lex, typed) ?? Infinity) < KNOWN_SPLIT_WORD_RANK) return false;
  // Última parte curta é a terminação da palavra: "pensarem" não é "pensar em",
  // "casados" não é "casa dos", "ligamos" não é "ligam os"
  return cand.text.length - cand.text.lastIndexOf(' ') - 1 >= KNOWN_SPLIT_LAST_PART;
}

/** Tamanho mínimo da última parte ao separar uma palavra que existe. */
const KNOWN_SPLIT_LAST_PART = 4;

/** Abaixo disto (as mais usadas), a palavra que existe fica como está na barra. */
const KNOWN_SPLIT_WORD_RANK = 3000;

/** Só a 1ª letra maiúscula: com a frase já começada, é um nome ("Rosalinda", "Kaique"). */
const MID_SENTENCE_NAME = /^\p{Lu}\p{Ll}+$/u;

/** Placar mínimo para sugerir separar uma palavra que já existe. */
const KNOWN_SPLIT_MIN_SCORE = 9;

/** As mais usadas que começam com cada prefixo (muitos começos se repetem a cada palavra). */
const topCache = new Map<string, Entry[]>();
const TOP_CACHE_MAX = 3000;
const TOP_N = 8;

/** As TOP_N palavras mais usadas que começam com `key` (sem a própria `key`). */
function topCompletions(lex: Lexicon, key: string): Entry[] {
  const cached = topCache.get(key);
  if (cached) return cached;
  const [start, end] = prefixRange(lex, key);
  const best: Entry[] = [];
  for (let i = start; i < end; i++) {
    const e = lex.sorted[i];
    if (e.key.length === key.length) continue;
    if (best.length < TOP_N) {
      best.push(e);
      if (best.length === TOP_N) best.sort((a, b) => a.rank - b.rank);
    } else if (e.rank < best[TOP_N - 1].rank) {
      // Insere no lugar certo (a lista já está em ordem)
      let j = TOP_N - 1;
      while (j > 0 && best[j - 1].rank > e.rank) {
        best[j] = best[j - 1];
        j--;
      }
      best[j] = e;
    }
  }
  if (best.length < TOP_N) best.sort((a, b) => a.rank - b.rank);
  if (topCache.size >= TOP_CACHE_MAX) topCache.clear();
  topCache.set(key, best);
  return best;
}

/** Correção por flexão (morphPt) com no máximo este custo de erro (tecla vizinha, inversão). */
const MORPH_FIX_MAX_COST = 1.2;
/** Posição equivalente de uma forma gerada: mais rara que a palavra-base ("comprar" → "comprássemos"). */
const morphRank = (baseRank: number) => baseRank * 2 + 1000;
/** Só flexões de palavras até esta posição recebem o acento sozinhas. */
const MORPH_AUTO_BASE_RANK = 20000;

/** Todas as candidatas para `typed`, com placar, origem e contexto expandido. */
function candidatesFor(
  lex: Lexicon,
  typed: string,
  prev?: string,
  fuzzy = true,
  contextWords?: string[],
  recent?: Set<string>,
): { list: Candidate[]; hasFix: boolean } {
  const lowerTyped = typed.toLowerCase();
  const key = toKey(typed);
  const known = isKnown(lex, typed);
  const found = new Map<string, Candidate>();
  const lang = currentLexiconLang;
  const neverSuggest = NEVER_SUGGEST_BY_LANG[lang] ?? NEVER_SUGGEST_BY_LANG.pt;
  const abbreviations = ABBREVIATIONS_BY_LANG[lang] ?? ABBREVIATIONS_BY_LANG.pt;

  const offer = (word: string, base: number, kind: Kind, morphRank?: number) => {
    if (word === lowerTyped || neverSuggest.has(word)) return;
    const { context, bonus } = phraseContext(word, prev, contextWords, recent);
    const colloc = contextWords ? getCollocationBoost(lang, contextWords, word) : 0;
    const score = base + CONTEXT_WEIGHT * context + colloc + bonus;
    const old = found.get(word);
    if (!old || score > old.score) found.set(word, { word, score, kind, context, morphRank });
  };
  const learned = personalWords(lang);
  const freq = (rank: number) => Math.log(weightOf(rank));

  // 0) Abreviação de conversa (só na barra, nunca sozinha)
  const expanded = own(abbreviations, lowerTyped);
  if (expanded) offer(expanded, 100, 'abbr');

  // 0.5) Expressões coladas conhecidas ("bomdia" → "bom dia", "thankyou" → "thank you"): a lista é
  // escolhida a dedo, então vale mesmo quando a forma colada aparece no dicionário
  {
    const commonSplit = own(splitPhrasesFor(lang), key);
    if (commonSplit) {
      found.set(commonSplit, {
        word: commonSplit,
        score: 42,
        kind: 'fix',
        context: 0,
      });
    }
  }

  // 1) Mesma palavra com acento: "voce" → "você", "nao" → "não"
  for (let e = lex.byKey.get(key); e; e = e.next) offer(e.word, freq(e.rank) + (known ? 0.5 : 4), 'accent');
  // Nome da agenda com o acento: "joao" → "João"
  const contact = systemNameByKey(key);
  if (contact) offer(contact.toLowerCase(), freq(CONTACT_RANK) + (known ? 0.5 : 4), 'accent');

  // 1.5) Flexão escrita sem acento: "comprassemos" → "comprássemos", "voces" → "vocês"
  if (lang === 'pt' && !known) {
    const m = analyzePt(morphLexicon, lowerTyped);
    if (m && m.form !== lowerTyped) {
      // Uma flexão é mais rara que a palavra-base: vale como uma posição mais para trás na lista
      const rank = morphRank(m.rank);
      offer(m.form, freq(rank) + 4, 'accent', rank);
    }
  }

  // 2) Completar a palavra (as mais usadas que começam assim)
  const best = topCompletions(lex, key).slice();
  // A frase anterior também ajuda a completar
  const following = nextWordsOf(prev);
  if (following) {
    for (const word of following.keys()) {
      const wk = toKey(word);
      if (wk.length <= key.length || !wk.startsWith(key)) continue;
      for (let e = lex.byKey.get(wk); e; e = e.next) {
        if (e.word === word && !best.includes(e)) best.push(e);
      }
    }
  }
  for (const e of best) offer(e.word, freq(e.rank) - 0.15 * (e.key.length - key.length), 'complete');

  // 2.5) Palavras da pessoa (gírias, apelidos, produtos) que começam assim
  for (const l of learned) {
    const lk = l.k;
    if (lk.length > key.length && lk.startsWith(key)) offer(l.key, learnedFreq(l.count) - 0.15 * (lk.length - key.length), 'complete');
  }

  // 2.6) Verbo conjugado que a lista não tem ("compraría" → "compraríamos"), quando o
  // dicionário quase não tem como completar
  if (lang === 'pt' && !known && key.length >= 5 && best.length < 3) {
    for (const v of verbCompletionsPt(morphLexicon, key, 3)) {
      const rank = morphRank(v.rank) * 2;
      offer(v.form, freq(rank) - 0.15 * (v.form.length - key.length), 'complete', rank);
    }
  }

  // 3) Corrigir erro de digitação (só se a palavra não existe)
  if (!known && key.length >= 2) {
    const edits = editsOf(key);
    for (const [candidate, cost] of edits) {
      for (let e = lex.byKey.get(candidate); e; e = e.next) offer(e.word, freq(e.rank) - cost + 1, 'fix');
    }
    // Erro de uma tecla numa flexão ("comprsrmos" não; "comprsmos" → "compramos" já está na lista;
    // "vendedorss" → "vendedoras"): só na busca completa, com as trocas baratas
    if (fuzzy && lang === 'pt' && key.length >= 5 && !hasFixIn(found)) {
      for (const [candidate, cost] of edits) {
        if (cost > MORPH_FIX_MAX_COST || lex.byKey.has(candidate)) continue;
        const m = analyzePt(morphLexicon, candidate);
        if (m) offer(m.form, freq(morphRank(m.rank)) - cost + 1, 'fix', morphRank(m.rank));
      }
    }
    // Também perto de uma palavra da pessoa ("Lindeisa" → "Lindeusa")
    if (key.length >= 3) {
      const limit = fuzzyLimit(key.length);
      for (const l of learned) {
        const lk = l.k;
        if (lk === key || Math.abs(lk.length - key.length) > 2) continue;
        const distance = keyboardDistance(key, lk, limit);
        if (distance <= limit) offer(l.key, learnedFreq(l.count) - FUZZY_DISTANCE_WEIGHT * distance + 4, 'fuzzy');
      }
    }
  }

  // 4) Erro de várias letras ou muito errada ("wetrndo" → "querendo", "geito" → "jeito"):
  // busca ampla pelo teclado e fonética
  const hasFix = hasFixIn(found);
  if (fuzzy && !known && !hasFix && key.length >= FUZZY_MIN_LENGTH && !gluedWins(lex, typed, found, prev, contextWords)) {
    for (const { e, distance } of fuzzyMatches(lex, key)) {
      offer(e.word, FUZZY_FREQ_WEIGHT * freq(e.rank) - FUZZY_DISTANCE_WEIGHT * distance + 4, 'fuzzy');
    }
  }
  return { list: [...found.values()].sort((a, b) => b.score - a.score), hasFix };
}

/**
 * Palavras coladas que vão ser separadas de qualquer jeito ("queroestar"): a busca ampla
 * só acharia um palpite fraco ("querida"), que perde para a separação. Pular a busca
 * deixa o espaço depois delas bem mais rápido.
 */
function gluedWins(lex: Lexicon, typed: string, found: Map<string, Candidate>, prev?: string, contextWords?: string[]): boolean {
  if (toKey(typed).length < 5 || !ONLY_LETTERS.test(typed) || LAUGH.test(typed) || isElongated(typed)) return false;
  const single = singleFix(lex, typed, [...found.values()].sort((a, b) => b.score - a.score));
  if (single) return false;
  const glued = findSplitWordCandidate(lex, typed, prev, contextWords, true);
  return !!glued && autoSplitOk(glued, null, typed, prev);
}

/** Palavras da pessoa + nomes da agenda, no formato das aprendidas (refeito só quando mudam). */
type Personal = ReturnType<typeof learnedWords>;
let personalCache: { lang: Lang; version: number; list: Personal } | null = null;
/** Um nome da agenda vale como uma palavra da pessoa usada umas vezes. */
const CONTACT_COUNT = 3;

function personalWords(lang: Lang): Personal {
  const learned = learnedWords(lang);
  const version = userWordsVersion() * 1000 + systemLexiconVersion();
  if (personalCache && personalCache.lang === lang && personalCache.version === version) return personalCache.list;
  const seen = new Set(learned.map(l => l.key));
  const list: Personal = [...learned];
  for (const name of systemNames()) {
    const key = name.toLowerCase();
    if (!seen.has(key)) list.push({ key, k: toKey(name), form: name, count: CONTACT_COUNT });
  }
  personalCache = { lang, version, list };
  return list;
}

/** Já há uma correção de verdade (erro simples ou acento) entre as candidatas? */
function hasFixIn(found: Map<string, Candidate>): boolean {
  for (const c of found.values()) if ((c.kind === 'fix' && !c.word.includes(' ')) || c.kind === 'accent') return true;
  return false;
}

/**
 * Última consulta (a barra e o espaço perguntam pela mesma palavra, com o mesmo
 * contexto): o espaço reaproveita o que a barra já calculou e não trava.
 */
let suggestMemo: { sig: string; fast: boolean; result: Suggestions } | null = null;

/**
 * Sugestões para a palavra que está sendo digitada.
 * `prevWord`: palavra anterior da frase ("^" no começo da frase).
 * `contextWords`: as últimas palavras da oração (até 12), para concordância e contexto.
 * `recentWords`: palavras já escritas na conversa (nomes, produtos), que sobem um pouco.
 * `fast`: sem a busca ampla (erros de várias letras); veja `partial` no resultado.
 */
export function suggest(
  typed: string,
  limit = 3,
  prevWord?: string,
  fast = false,
  contextWords?: string[],
  recentWords?: string[],
): Suggestions {
  const lex = ensureLexicon();
  if (!lex || !typed) return { unknown: false, words: [], autocorrect: null, split: null };
  const sig = [
    lex.lang, typed, limit, prevWord ?? '', userWordsVersion(), systemLexiconVersion(),
    contextWords?.join(' ') ?? '', recentWords?.join(' ') ?? '',
  ].join('\u0001');
  // A rápida sem nada pendente é igual à completa
  if (suggestMemo && suggestMemo.sig === sig && (suggestMemo.fast === fast || (suggestMemo.fast && !suggestMemo.result.partial) || !suggestMemo.fast)) {
    return suggestMemo.result;
  }
  const result = computeSuggestions(lex, typed, limit, prevWord, fast, contextWords, recentWords);
  suggestMemo = { sig, fast, result };
  return result;
}

function computeSuggestions(
  lex: Lexicon,
  typed: string,
  limit: number,
  prevWord: string | undefined,
  fast: boolean,
  contextWords?: string[],
  recentWords?: string[],
): Suggestions {
  const prev = prevWord && bigramKey(prevWord);
  const lowerTyped = typed.toLowerCase();

  // Regra absoluta para "deus" em português: SEMPRE "Deus" com D maiúsculo
  if (currentLexiconLang === 'pt' && lowerTyped === 'deus') {
    return { unknown: false, words: ['Deus'], autocorrect: 'Deus', split: null };
  }
  if (currentLexiconLang === 'pt' && lowerTyped === 'deuses') {
    return { unknown: false, words: ['Deuses'], autocorrect: 'Deuses', split: null };
  }

  // Alongada ("boaaaa", "simmm"): fica como está; a barra oferece a forma normal
  if (isElongated(lowerTyped) && !isKnown(lex, typed)) {
    const shorter = [lowerTyped.replace(/(.)\1{2,}/g, '$1'), lowerTyped.replace(/(.)\1{2,}/g, '$1$1')];
    const words = [...new Set(shorter.filter(w => isKnown(lex, w)).map(w => matchCase(typed, displayForm(w))))].slice(0, limit);
    return { unknown: words.length > 0, words, autocorrect: null, split: null };
  }

  const recent = recentWords?.length ? new Set(recentWords) : undefined;
  const known = isKnown(lex, typed);
  const { list: all, hasFix } = candidatesFor(lex, typed, prev, !fast, contextWords, recent);
  const partial = fast && !known && !hasFix && toKey(typed).length >= FUZZY_MIN_LENGTH;
  const fix = pickAutocorrect(lex, typed, known, all, prev, contextWords);

  // A correção automática vai na frente (é a que aparece em destaque)
  const ordered = fix ? [fix, ...all.filter(c => c !== fix)] : all;

  // Nomes próprios e marcas (ex.: WhatsApp, iPhone, Pix, Deus) ou contrações
  const proper = displayForm(lowerTyped);
  // Tudo em maiúsculas de propósito ("PIX", "CPF"): fica como a pessoa escreveu
  const shouting = typed.length >= 2 && typed.length <= 5 && typed === typed.toUpperCase() && typed !== lowerTyped;
  const form = shouting ? undefined : proper !== lowerTyped ? proper : own(DISPLAY_FORMS[currentLexiconLang], lowerTyped);
  const autocorrect = fix
    ? matchCase(typed, displayForm(fix.word))
    : form && form !== typed
    ? matchCase(typed, form)
    : null;

  // Separação de palavras coladas: opção à esquerda, nunca no lugar da palavra.
  // Se a palavra só precisava de acento ou de uma letra ("amanha" → "amanhã"), não há o que separar
  // (Com a separação já como correção, não procura outra: no espaço, isso custava uma busca inteira)
  const splitText = !fix ? splitSuggestion(lex, typed, known, prev, contextWords) : null;
  const split = splitText && splitText !== autocorrect ? splitText : null;

  const shown = ordered.map(c => matchCase(typed, displayForm(c.word)));
  const words = [...new Set(autocorrect ? [autocorrect, ...shown] : shown)]
    .filter(w => w !== typed && w !== split)
    .slice(0, limit);
  return {
    unknown: !known && words.length > 0,
    words,
    autocorrect,
    split,
    partial,
  };
}

/** Usos para a pessoa "costumar" escrever de um jeito (ver userWords). */
const LEARNED_MIN = 2;

/** Risadas de conversa: nunca são erro. */
const LAUGH = /^(?:k{2,}|(?:rs){2,}r?|(?:h[aeiu]){2,}h?|(?:j[aeiou]){2,}j?|(?:hue){2,})$/i;

/** A forma com acento é tantas vezes mais usada: é a que a pessoa quer ("duvida" → "dúvida"). */
const ACCENT_RATIO = 5;
/** Existem mesmo sem acento e são comuns na conversa: só mudam pelo contexto. */
const PLAIN_OK = new Set(['sos', 'pos', 'faca', 'mare', 'bebe']);

/**
 * Acento pelo contexto numa palavra que existe com e sem acento ("pao/pão",
 * "esta/está", "e/é"): só troca quando a frase pede claramente a acentuada ou
 * quando ela é muito mais comum, e nunca se a pessoa costuma escrever sem acento.
 */
function contextualAccent(lex: Lexicon, typed: string, prev?: string, contextWords?: string[]): Candidate | null {
  const lower = typed.toLowerCase();
  const key = toKey(typed);
  if (key !== lower) return null; // já tem acento
  const forms = formsOf(lex, key);
  if (!forms || forms.length < 2) return null;
  const typedRank = forms.find(f => f.word === lower)?.rank ?? Infinity;
  const lang = currentLexiconLang;
  const typedUse = userCount(lang, lower);
  let best: Candidate | null = null;
  for (const f of forms) {
    if (f.word === lower || toKey(f.word) !== key) continue;
    if (typedUse >= LEARNED_MIN && typedUse > userCount(lang, f.word)) return null;
    const ctxA = phraseContext(f.word, prev, contextWords, undefined).context;
    const ctxT = phraseContext(lower, prev, contextWords, undefined).context;
    // As duas formas muito usadas (esta/está, nos/nós): só pelo contexto da frase.
    // "e/é" pede contexto bem forte ("isso é"): "ele e ela" é comum demais
    const bothCommon = f.rank < 600 && typedRank < 600;
    const byContext = ctxA - ctxT >= (key.length === 1 ? 4 : 2);
    const byFrequency = !bothCommon && !PLAIN_OK.has(lower) && ctxA >= ctxT && typedRank >= f.rank * ACCENT_RATIO;
    if (!byContext && !byFrequency) continue;
    const score = ctxA - ctxT + Math.log(typedRank / f.rank);
    if (!best || score > best.score) best = { word: f.word, score, kind: 'accent', context: ctxA };
  }
  return best;
}

/**
 * Correção automática: quando a palavra digitada não existe, não é abreviação
 * e a melhor correção ganha com folga das outras. Palavra que existe só ganha
 * acento pelo contexto. A separação de palavras coladas nunca entra sozinha
 * (só as frases conhecidas, como "bomdia").
 */
function pickAutocorrect(
  lex: Lexicon,
  typed: string,
  known: boolean,
  all: Candidate[],
  prev?: string,
  contextWords?: string[],
): Candidate | null {
  if (!typed || !ONLY_LETTERS.test(typed)) return null;
  // Risada ("kkkk", "rsrs", "hahaha", "jajaja") e alongada ("Boaaaa"): é de propósito
  if (LAUGH.test(typed) || isElongated(typed)) return null;
  // Sigla em maiúsculas (CPF, PIX, CNPJ, ASAP): não é erro de digitação
  if (typed.length >= 2 && typed.length <= 5 && typed === typed.toUpperCase()) return null;
  if (known) {
    if (isLearned(currentLexiconLang, typed) || isSystemName(typed)) return null;
    // Forma colada que aparece no dicionário ("thankyou", "porfavor"): a lista feita a dedo manda
    const curated = own(splitPhrasesFor(currentLexiconLang), toKey(typed));
    const split = curated ? all.find(c => c.word === curated) : undefined;
    if (split) return split;
    return contextualAccent(lex, typed, prev, contextWords);
  }
  if (typed.length < 2) return null;
  const abbreviations = ABBREVIATIONS_BY_LANG[currentLexiconLang] ?? ABBREVIATIONS_BY_LANG.pt;
  if (own(abbreviations, typed.toLowerCase())) return null;
  const single = singleFix(lex, typed, all);
  // Duas (ou três) palavras coladas ("euvou" → "eu vou"): as partes existem como estão.
  // Vale mais que trocar por uma palavra só, salvo quando faltava só o acento
  if (single?.kind !== 'accent' && toKey(typed).length >= 5) {
    const glued = findSplitWordCandidate(lex, typed, prev, contextWords, true, true);
    const slip = spaceKeySplit(lex, typed, single, prev);
    // "vocêcestá" lê "você cesta" ou, com o "c" no lugar do espaço, "você está": vale a que a língua usa
    const better = !!glued && !!slip && slip.pair > 0 && slip.score > glued.score + SPACE_KEY_COST;
    if (glued && !better && autoSplitOk(glued, single, typed, prev)) return { word: glued.text, score: glued.score, kind: 'fix', context: 0 };
    const other = slip?.text ?? lastLetterSplit(lex, typed, single);
    if (other) return { word: other, score: 0, kind: 'fix', context: 0 };
  }
  return single;
}

/** Letras em cima da barra de espaço: o dedo que quis o espaço cai numa delas. */
const SPACE_NEIGHBORS = 'cvbnm';
/** Placar mínimo das duas partes, e com uma parte de até 3 letras (mais fácil de ser acaso). */
const SPACE_KEY_MIN = 5;
const SPACE_KEY_SHORT_MIN = 6.5;
/** Quanto a leitura com a letra a mais tem de ganhar da separação simples. */
const SPACE_KEY_COST = 3;

/**
 * O dedo pegou uma letra de baixo em vez do espaço ("muitonbom" → "muito bom", "tebligar" →
 * "te ligar"): tirando a letra, sobram duas palavras comuns. Só quando não há uma correção
 * de uma palavra só que explique melhor o que foi digitado.
 */
function spaceKeySplit(lex: Lexicon, typed: string, single: Candidate | null, prev?: string): SpaceSlip | null {
  if (single && single.kind !== 'fuzzy') return null;
  if (prev && prev !== '^' && MID_SENTENCE_NAME.test(typed)) return null;
  const key = toKey(typed);
  const lower = typed.toLowerCase();
  const n = key.length;
  if (n < 6 || lower.length !== n) return null;
  const never = NEVER_SUGGEST_BY_LANG[currentLexiconLang] ?? NEVER_SUGGEST_BY_LANG.pt;
  let best: SpaceSlip | null = null;
  for (let i = 1; i <= n - 3; i++) {
    if (!SPACE_NEIGHBORS.includes(key[i])) continue;
    const a = exactPart(lex, key.slice(0, i), lower.slice(0, i));
    if (!a) continue;
    const b = exactPart(lex, key.slice(i + 1), lower.slice(i + 1));
    if (!b) continue;
    const w1 = a.word.toLowerCase();
    const w2 = b.word.toLowerCase();
    if (never.has(w1) || never.has(w2) || w1 === w2) continue;
    const pair = contextStrength(w1, w2) + Math.min(9, pairCount(currentLexiconLang, w1, w2) * 2);
    // Uma letra só na frente ("o", "a", "e"): só com uma palavra inteira depois
    if (i === 1 && (w2.length < 5 || b.rank > THREE_WAY_RANK)) continue;
    const short = Math.min(w1.length, w2.length) <= 3;
    const score = 22 - Math.log(a.rank + 10) - Math.log(b.rank + 10) + pair * 1.6 + (prev ? contextStrength(prev, w1) * 0.8 : 0);
    if (score < (short ? SPACE_KEY_SHORT_MIN : SPACE_KEY_MIN)) continue;
    if (!best || score > best.score) best = { text: `${i === 1 ? lower[0] : a.word} ${b.word}`, score, pair };
  }
  return best;
}

interface SpaceSlip {
  text: string;
  score: number;
  /** Força do par na língua (0 = nunca visto junto). */
  pair: number;
}

/** Até esta posição a palavra é comum o bastante para a letra que sobrou ser outra palavra. */
const LAST_LETTER_RANK = 9000;

/**
 * Palavra inteira + "e", "o", "a" ou "é" colados no fim ("piscinae" → "piscina e",
 * "dúvidaé" → "dúvida é"). Letra repetida ou vizinha da última é o dedo que escorregou.
 */
function lastLetterSplit(lex: Lexicon, typed: string, single: Candidate | null): string | null {
  if (currentLexiconLang !== 'pt') return null;
  const lower = typed.toLowerCase();
  const key = toKey(typed);
  if (key.length < 5 || lower.length !== key.length) return null;
  const head = key.slice(0, -1);
  const tail = lower.slice(-1);
  if (!'aeoéà'.includes(tail)) return null;
  // Outra correção que não é só apagar essa letra ("mulhere" → "mulheres")
  if (single && single.kind !== 'fuzzy' && toKey(single.word) !== head) return null;
  const last = codeIndex(key.charCodeAt(key.length - 2));
  const letter = codeIndex(key.charCodeAt(key.length - 1));
  if (tail === key[key.length - 1] && (last === letter || costTable(currentLexiconLang)[letter * 27 + last] <= 0.7)) return null;
  const word = exactPart(lex, head, lower.slice(0, -1));
  return word && word.rank <= LAST_LETTER_RANK ? `${word.word} ${tail}` : null;
}

/**
 * A separação entra sozinha no espaço? Uma troca por uma palavra só com várias letras
 * diferentes ("queroestar" → "querida") é um palpite fraco: perde para duas palavras
 * exatas e comuns ("quero estar"). Contra uma troca de uma letra, só um par que a
 * língua (ou a pessoa) usa, com folga.
 */
function autoSplitOk(glued: SplitCandidate, single: Candidate | null, typed: string, prev?: string): boolean {
  const never = NEVER_SUGGEST_BY_LANG[currentLexiconLang] ?? NEVER_SUGGEST_BY_LANG.pt;
  const parts = glued.text.split(' ').map(toKey);
  if (glued.text.split(' ').some(w => never.has(w.toLowerCase())) || parts.some(w => never.has(w))) return false;
  const last = parts[parts.length - 1];
  // "vocal mente", "falar falar": terminação ou repetição, não duas palavras
  if (last === 'mente' || parts[0] === last) return false;
  // A troca só apagaria a outra parte ("seudicionário" → "dicionário"): melhor separar que engolir
  const swallows = !!single && parts.includes(toKey(single.word));
  if (parts[0].length === 1) return swallows || !single || single.kind === 'fuzzy';
  const weakRival = !single || single.kind === 'fuzzy' || (swallows && !!glued.linked);
  const pair = glued.pair ?? 0;
  const rarest = glued.rarest ?? Infinity;
  // Par que a língua usa
  if (pair > 0 && glued.score >= AUTO_SPLIT_MIN + (weakRival ? 0 : AUTO_SPLIT_RIVAL)) return true;
  if (!weakRival) return false;
  // Maiúscula no meio da frase é nome ("Rosalinda", "Deusdete"): só com par conhecido.
  // No começo da frase ("^") a maiúscula é a automática
  if (prev && prev !== '^' && MID_SENTENCE_NAME.test(typed)) return false;
  // Ligação + palavra ("noícone"), par conhecido, ou duas palavras cheias com placar bom
  if (glued.linked || (pair > 0 && last.length >= 3) || (last.length >= 4 && glued.score >= AUTO_SPLIT_FULL_MIN)) return true;
  // Partes entre as mais usadas
  if (rarest <= AUTO_SPLIT_RANK && glued.score >= AUTO_SPLIT_MIN) return true;
  // Partes comuns ("vamos marcar", "guarda chuva"); uma parte curta tem de ser bem comum
  // ("me", "vou", "ver"), senão nomes viram duas palavras ("Kaique" → "Kai que")
  return rarest <= AUTO_SPLIT_WIDE_RANK && (glued.rarestShort ?? 0) <= AUTO_SPLIT_SHORT_RANK && glued.score >= AUTO_SPLIT_WIDE_MIN;
}

/** Placar mínimo para separar sozinho, no espaço, uma palavra que não existe. */
const AUTO_SPLIT_MIN = 7;
/** Sem par conhecido, as duas partes têm de estar entre as palavras mais usadas. */
const AUTO_SPLIT_RANK = 800;
/** Folga a mais quando a palavra também tem uma correção de uma letra. */
const AUTO_SPLIT_RIVAL = 4;
/** Partes comuns, mas não entre as mais usadas: o par ainda tem de ser bom. */
const AUTO_SPLIT_WIDE_RANK = 4500;
const AUTO_SPLIT_WIDE_MIN = 7;
/** Duas palavras inteiras (a última com 4 letras ou mais), sem par conhecido. */
const AUTO_SPLIT_FULL_MIN = 6;
/** Parte de até 3 letras: só as bem comuns. */
const AUTO_SPLIT_SHORT_RANK = 1000;

/** A melhor troca por uma palavra só (ou por uma frase colada da lista feita a dedo). */
function singleFix(lex: Lexicon, typed: string, all: Candidate[]): Candidate | null {
  const typedLength = toKey(typed).length;
  const curatedSplit = own(splitPhrasesFor(currentLexiconLang), toKey(typed));
  const fixes = all.filter(c => {
    // Só as frases coladas conhecidas ("bom dia") entram sozinhas
    if (c.word.includes(' ')) return c.word === curatedSplit;
    // Palavra da pessoa bem perto do digitado ("Lindeisa" → "Lindeusa")
    if (isLearned(currentLexiconLang, c.word)) return c.kind === 'fuzzy' || c.kind === 'fix';
    // Nome da agenda: o acento ("joao" → "João") ou bem perto do digitado
    if (isSystemName(c.word) && rankIn(lex, c.word) === undefined) return c.kind === 'accent' || c.kind === 'fuzzy' || c.kind === 'fix';
    // Flexão que só precisava do acento ("comprassemos" → "comprássemos") de uma palavra
    // nada rara: é certeira ("tecas" não vira "teças": "tecer" é raro demais)
    if (c.kind === 'accent' && c.morphRank !== undefined && c.morphRank <= morphRank(MORPH_AUTO_BASE_RANK)) return true;
    // Está na lista e só faltou o acento ("documentacao", "condominio"): certeira, mesmo sendo rara
    if (c.kind === 'accent' && rankIn(lex, c.word) !== undefined) return true;
    const rank = c.morphRank ?? rankIn(lex, c.word) ?? Infinity;
    if (rank > COMMON_RANK && !seenInSentences(c.word)) return false;
    if (c.kind === 'accent' || c.kind === 'fix' || c.kind === 'fuzzy') return true;
    // Faltou só a última letra: "obrigad" → "obrigado"
    return c.kind === 'complete' && toKey(c.word).length === typedLength + 1;
  });
  const best = fixes[0];
  if (!best) return null;
  // Acento ou frase colada conhecida é certeiro
  if (best.kind === 'accent' || best.word.includes(' ')) return best;
  // Rival que só muda a última letra não trava: vale a mais comum
  const stem = (w: string) => toKey(w).slice(0, -1);
  const rival = fixes.slice(1).find(c => stem(c.word) !== stem(best.word));
  // Erro de várias letras: só corrige sozinho com folga maior sobre a 2ª
  const margin = best.kind === 'fuzzy' ? FUZZY_MARGIN : AUTOCORRECT_MARGIN;
  if (rival && best.score - rival.score < margin && best.context <= rival.context) return null;
  return best;
}

/**
 * A busca ampla pode mudar as sugestões desta palavra?
 */
export function needsFullSuggest(typed: string, prevWord?: string, contextWords?: string[]): boolean {
  if (typed.length < FUZZY_MIN_LENGTH) return false;
  return !!suggest(typed, 3, prevWord, true, contextWords).partial;
}

/**
 * Próximas palavras prováveis depois de `prev` (após o espaço): o jeito da
 * pessoa escrever primeiro, depois as frases conhecidas e as combinações da
 * língua, pesando também as palavras mais para trás na mensagem e a conversa.
 */
export function predictNext(prev: string, limit = 3, contextWords?: string[], recentWords?: string[]): string[] {
  const lex = ensureLexicon();
  if (!lex) return [];
  const results: string[] = [];
  const seen = new Set<string>();
  const neverSuggest = NEVER_SUGGEST_BY_LANG[currentLexiconLang] ?? NEVER_SUGGEST_BY_LANG.pt;
  const push = (w: string) => {
    if (neverSuggest.has(w.toLowerCase())) return;
    const form = displayForm(w);
    if (seen.has(form.toLowerCase())) return;
    seen.add(form.toLowerCase());
    results.push(form);
  };

  // 1. O que a pessoa costuma escrever depois desta palavra
  if (prev !== '^') for (const w of nextFromPairs(currentLexiconLang, bigramKey(prev)).slice(0, 2)) push(w);

  // 2. Predições contextuais avançadas pelo histórico da oração
  if (contextWords && contextWords.length > 0) {
    for (const w of getContextualNextPredictions(currentLexiconLang, contextWords)) push(w);
  }

  // 3. Combinações da língua: as seguintes de `prev`, pesando as palavras mais para trás
  // na mensagem ("trigrama") e a conversa; sem seguintes conhecidas, as da palavra anterior a ela
  if (results.length < limit) {
    const recent = recentWords?.length ? new Set(recentWords) : undefined;
    const pool = new Map<string, number>();
    const next = nextWordsOf(bigramKey(prev));
    if (next) for (const [w, strength] of next) pool.set(w, strength);
    const n = contextWords?.length ?? 0;
    if (n >= 2 && pool.size < limit) {
      const back = nextWordsOf(bigramKey(contextWords![n - 2]));
      if (back) for (const [w, strength] of back) if (!pool.has(w)) pool.set(w, strength * 0.3);
    }
    const scored = [...pool.entries()].map(([w, strength]) => {
      const { bonus } = phraseContext(w, undefined, contextWords, recent);
      return [w, strength + bonus] as const;
    });
    scored.sort((a, b) => b[1] - a[1]);
    for (const [w] of scored) {
      if (results.length >= limit) break;
      push(w);
    }
  }

  return results.slice(0, limit);
}

/** Mantém maiúsculas como a pessoa digitou (para quem aplica a correção). */
export { matchCase };
