/**
 * Flexões do português geradas na hora (sem lista gravada).
 *
 * O dicionário tem as 40 mil palavras mais usadas, mas o português tem centenas
 * de milhares de formas: "comprássemos", "enviaríamos", "vendedoras", "boletinhos",
 * "rapidíssimo", "fazê-lo". Guardar todas no teclado do iPhone (limite de ~60–70 MB
 * para o processo inteiro) custaria vários MB. Aqui elas são reconhecidas por
 * regras, a partir das palavras do dicionário:
 *
 *  - verbos regulares (-ar, -er, -ir) em todos os tempos simples, gerúndio e
 *    particípio, com as trocas de grafia (fiquei, pague, comece, conheço, protejo,
 *    dirijo, passeio, traduz). Irregulares (ser, ter, fazer, pôr, vir...) e os
 *    "quase regulares" (sinto, durmo, peço, perco) ficam só nos tempos que não
 *    mudam — as formas irregulares já estão no dicionário;
 *  - plural (casas, luzes, homens, animais, papéis, fáceis, condições, meses),
 *    feminino (vendedora, corretora, portuguesa) e os dois juntos;
 *  - diminutivo (rapidinho, cafezinho, amiguinho, barquinho, pãozinho),
 *    superlativo (lindíssima, riquíssimo) e advérbio em -mente (rapidamente);
 *  - pronome com hífen (fazê-lo, mostrá-la, envie-me, segunda-feira).
 *
 * Só precisa saber se uma palavra-base existe e o quanto ela é usada (`MorphLexicon`).
 * Custo: dezenas de comparações de final de palavra por consulta, com cache.
 */
import { toKey } from './lexicon';

export interface MorphLexicon {
  /** Posição da palavra exata (com acento) na lista de frequência, ou undefined. */
  rankOf(word: string): number | undefined;
  /** Formas reais com esta chave sem acento (a mais usada primeiro). */
  formsOf(key: string): ReadonlyArray<{ word: string; rank: number }> | undefined;
}

type Cls = 'ar' | 'er' | 'ir';

/** Irregulares de verdade e as famílias deles (manter, compor, prever...): ficam com o dicionário. */
const IRREGULAR = new Set([
  'ser', 'estar', 'ter', 'haver', 'ir', 'vir', 'ver', 'dar', 'ler', 'crer', 'rir', 'pôr', 'por', 'sorrir',
  'reler', 'descrer', 'prover', 'manter', 'obter', 'conter', 'deter', 'reter', 'entreter', 'abster', 'ater',
  'suster', 'convir', 'intervir', 'provir', 'advir', 'prever', 'rever', 'antever', 'compor', 'propor', 'dispor',
  'expor', 'impor', 'opor', 'repor', 'supor', 'depor', 'transpor', 'odiar', 'mediar', 'ansiar', 'remediar',
  'incendiar', 'intermediar', 'parir', 'polir', 'aderir',
]);
/** Terminações de verbos irregulares (desfazer, contradizer, requerer...). */
const IRREGULAR_ENDINGS = ['fazer', 'dizer', 'trazer', 'poder', 'querer', 'saber', 'caber', 'haver', 'guar', 'quar', 'guer', 'quir', 'uir', 'air', 'oer', 'oir'];
/** Só o presente é irregular (valho, perco, peço, ouço): o resto entra. */
const PARTIAL_ENDINGS = ['valer', 'perder', 'pedir', 'medir', 'ouvir', 'guir'];
/** Particípio irregular (aberto, coberto, escrito): não gera o regular. */
const NO_PARTICIPLE_ENDINGS = ['abrir', 'cobrir', 'screver'];

const endsWithAny = (w: string, list: string[]) => list.some(e => w.endsWith(e));

/** Tira acento agudo e circunflexo, mantém til e cedilha ("rápido" → "rapido", "pão" fica). */
function softKey(word: string): string {
  return word
    .replace(/[áàâ]/g, 'a')
    .replace(/[éê]/g, 'e')
    .replace(/í/g, 'i')
    .replace(/[óô]/g, 'o')
    .replace(/ú/g, 'u');
}

/** Última vogal do radical (para os verbos em -ir que mudam a vogal: sinto, durmo, sobe). */
function lastVowel(stem: string): string {
  for (let i = stem.length - 1; i >= 0; i--) {
    const c = stem[i];
    if ('aeiou'.includes(c)) return c;
  }
  return '';
}

/** Antes de "e" (verbos em -ar): fic→fiqu, pag→pagu, começ→comec. */
function beforeE(stem: string): string {
  if (stem.endsWith('c')) return `${stem.slice(0, -1)}qu`;
  if (stem.endsWith('g')) return `${stem.slice(0, -1)}gu`;
  if (stem.endsWith('ç')) return `${stem.slice(0, -1)}c`;
  return stem;
}

/** Antes de "a"/"o" (verbos em -er/-ir): conhec→conheç, proteg→protej. */
function beforeAO(stem: string): string {
  if (stem.endsWith('c')) return `${stem.slice(0, -1)}ç`;
  if (stem.endsWith('g')) return `${stem.slice(0, -1)}j`;
  return stem;
}

/** Terminações de cada tempo (sem "vós"). */
const ENDINGS: Record<Cls, { pret: string[]; imperf: string[]; plup: string[]; subjImp: string[]; ger: string; part: string }> = {
  ar: {
    pret: ['ei', 'aste', 'ou', 'amos', 'aram'],
    imperf: ['ava', 'avas', 'ávamos', 'avam'],
    plup: ['ara', 'aras', 'áramos'],
    subjImp: ['asse', 'asses', 'ássemos', 'assem'],
    ger: 'ando',
    part: 'ado',
  },
  er: {
    pret: ['i', 'este', 'eu', 'emos', 'eram'],
    imperf: ['ia', 'ias', 'íamos', 'iam'],
    plup: ['era', 'eras', 'êramos'],
    subjImp: ['esse', 'esses', 'êssemos', 'essem'],
    ger: 'endo',
    part: 'ido',
  },
  ir: {
    pret: ['i', 'iste', 'iu', 'imos', 'iram'],
    imperf: ['ia', 'ias', 'íamos', 'iam'],
    plup: ['ira', 'iras', 'íramos'],
    subjImp: ['isse', 'isses', 'íssemos', 'issem'],
    ger: 'indo',
    part: 'ido',
  },
};

/** Todas as formas simples de um verbo regular (ou as que não mudam, nos quase regulares). */
export function conjugate(inf: string): string[] {
  const cls = inf.slice(-2) as Cls;
  if (!(cls === 'ar' || cls === 'er' || cls === 'ir') || inf.length < 4) return [];
  if (IRREGULAR.has(inf) || endsWithAny(inf, IRREGULAR_ENDINGS)) return [];
  const stem = inf.slice(0, -2);
  const e = ENDINGS[cls];
  const out: string[] = [];
  const add = (s: string, ending: string) => out.push(s + ending);

  // Presente e subjuntivo presente: só quando não há troca de vogal ou de radical
  const hiatus = /[aeiou][iu][^aeiou]+$/.test(stem); // saúdo, proíbo, reúno
  const vowel = lastVowel(stem);
  const partial = hiatus || endsWithAny(inf, PARTIAL_ENDINGS) || (cls === 'ir' && (vowel === 'e' || vowel === 'o'));
  if (!partial) {
    if (cls === 'ar') {
      if (stem.endsWith('e')) {
        // -ear: passeio, passeias, passeia, passeamos, passeiam / passeie, passeemos
        ['io', 'ias', 'ia', 'iam', 'ie', 'ies', 'iem'].forEach(x => add(stem, x));
        add(stem, 'amos');
        add(stem, 'emos');
      } else {
        ['o', 'as', 'a', 'amos', 'am'].forEach(x => add(stem, x));
        const soft = beforeE(stem);
        ['e', 'es', 'emos', 'em'].forEach(x => add(soft, x));
      }
    } else {
      const hard = beforeAO(stem);
      add(hard, 'o');
      if (!(cls === 'ir' && vowel === 'u')) {
        // -uzir: traduz (sem o "e")
        add(stem, 'es');
        if (stem.endsWith('uz')) out.push(stem);
        else add(stem, 'e');
        add(stem, 'em');
      }
      add(stem, cls === 'er' ? 'emos' : 'imos');
      ['a', 'as', 'amos', 'am'].forEach(x => add(hard, x));
    }
  } else if (cls !== 'ar') {
    add(stem, cls === 'er' ? 'emos' : 'imos');
  } else {
    add(stem, 'amos');
  }

  // Pretérito perfeito (fiquei, paguei, comecei)
  e.pret.forEach((x, i) => add(i === 0 && cls === 'ar' ? beforeE(stem) : stem, x));
  e.imperf.forEach(x => add(stem, x));
  // Futuro, condicional, futuro do subjuntivo / infinitivo pessoal
  ['ei', 'ás', 'á', 'emos', 'ão', 'ia', 'ias', 'íamos', 'iam', 'es', 'mos', 'em'].forEach(x => add(inf, x));
  out.push(inf);
  add(stem, e.ger);
  // Particípio: comprado, comprada, comprados, compradas
  if (!endsWithAny(inf, NO_PARTICIPLE_ENDINGS)) ['o', 'a', 'os', 'as'].forEach(x => add(stem + e.part.slice(0, -1), x));
  e.subjImp.forEach(x => add(stem, x));
  // Mais-que-perfeito simples por último (raro na conversa: vem depois ao completar)
  e.plup.forEach(x => add(stem, x));
  return out;
}

/** Terminações (sem acento) que um verbo pode ter: para achar o infinitivo a partir da forma. */
let verbSuffixKeys: string[] | null = null;
function suffixKeys(): string[] {
  if (verbSuffixKeys) return verbSuffixKeys;
  const set = new Set<string>(['io', 'ie', 'ies', 'iem', 'ias', 'ia', 'iam']);
  const sample: Record<Cls, string> = { ar: 'xxxar', er: 'xxxer', ir: 'xxxir' };
  for (const cls of ['ar', 'er', 'ir'] as Cls[]) {
    for (const form of conjugate(sample[cls])) set.add(toKey(form.slice(3)));
  }
  set.delete('');
  verbSuffixKeys = [...set].sort((a, b) => b.length - a.length);
  return verbSuffixKeys;
}

/** Verbos confirmados (o dicionário tem o gerúndio, o particípio ou o pretérito). */
const verbCache = new Map<string, boolean>();
const conjCache = new Map<string, string[]>();
const CACHE_MAX = 600;

function isVerb(lex: MorphLexicon, inf: string): boolean {
  const hit = verbCache.get(inf);
  if (hit !== undefined) return hit;
  const cls = inf.slice(-2) as Cls;
  let ok = false;
  if ((cls === 'ar' || cls === 'er' || cls === 'ir') && inf.length >= 4) {
    const stem = inf.slice(0, -2);
    const e = ENDINGS[cls];
    ok = [stem + e.ger, stem + e.part, stem + e.pret[2], stem + e.pret[4]].some(w => lex.rankOf(w) !== undefined);
  }
  if (verbCache.size > CACHE_MAX * 4) verbCache.clear();
  verbCache.set(inf, ok);
  return ok;
}

function conjugated(inf: string): string[] {
  let forms = conjCache.get(inf);
  if (!forms) {
    forms = conjugate(inf);
    if (conjCache.size > CACHE_MAX) conjCache.clear();
    conjCache.set(inf, forms);
  }
  return forms;
}

/** Infinitivos do dicionário (verbos de verdade) com esta chave. */
function verbsWithKey(lex: MorphLexicon, infKey: string): Array<{ word: string; rank: number }> {
  const forms = lex.formsOf(infKey);
  if (!forms) return [];
  return forms.filter(f => /(?:ar|er|ir)$/.test(f.word) && f.word === f.word.toLowerCase() && isVerb(lex, f.word));
}

/** Forma verbal com esta chave (sem acento), já escrita certa, e o infinitivo dela. */
function analyzeVerb(lex: MorphLexicon, key: string): { form: string; rank: number } | null {
  const tried = new Set<string>();
  const tryInf = (infKey: string) => {
    if (tried.has(infKey)) return null;
    tried.add(infKey);
    for (const v of verbsWithKey(lex, infKey)) {
      for (const f of conjugated(v.word)) if (toKey(f) === key) return { form: f, rank: v.rank };
    }
    return null;
  };
  // -uzir: "traduz"
  if (key.endsWith('uz')) {
    const r = tryInf(`${key}ir`);
    if (r) return r;
  }
  for (const sfx of suffixKeys()) {
    if (!key.endsWith(sfx) || key.length - sfx.length < 2) continue;
    const stem = key.slice(0, -sfx.length);
    const stems = [stem];
    if (stem.endsWith('qu')) stems.push(`${stem.slice(0, -2)}c`);
    if (stem.endsWith('gu')) stems.push(`${stem.slice(0, -2)}g`);
    if (stem.endsWith('j')) stems.push(`${stem.slice(0, -1)}g`);
    for (const s of stems) {
      for (const cls of ['ar', 'er', 'ir']) {
        const r = tryInf(s + cls);
        if (r) return r;
      }
    }
  }
  return null;
}

/** Palavras comuns demais para ganhar plural/feminino por regra ("que" → "ques", "isso" → "issa"). */
const NOMINAL_MIN_RANK = 1000;

const ACUTE_ELSEWHERE = /[áéíóúâêô]/;

/** Plural de uma palavra (as regras do português). */
function pluralsOf(w: string): string[] {
  if (/[aeiouáéíóúâêô]$/.test(w) || /[ãõ]$/.test(w)) return [`${w}s`];
  if (w.endsWith('ão')) return [`${w.slice(0, -2)}ões`, `${w.slice(0, -2)}ães`, `${w}s`];
  if (/[rz]$/.test(w)) return [`${w}es`];
  if (w.endsWith('ês')) return [`${w.slice(0, -2)}eses`];
  if (w.endsWith('m')) return [`${w.slice(0, -1)}ns`];
  if (w.endsWith('al')) return [`${w.slice(0, -1)}is`];
  if (w.endsWith('ul')) return [`${w.slice(0, -1)}is`];
  const head = w.slice(0, -2);
  if (w.endsWith('el')) return [ACUTE_ELSEWHERE.test(head) ? `${head}eis` : `${head}éis`];
  if (w.endsWith('ol')) return [ACUTE_ELSEWHERE.test(head) ? `${head}ois` : `${head}óis`];
  if (w.endsWith('il')) return [ACUTE_ELSEWHERE.test(head) ? `${head}eis` : `${head}is`];
  return [];
}

/**
 * Feminino de uma palavra masculina, só onde a regra não erra: quem faz algo
 * (vendedor → vendedora, corretor → corretora) e gentílico (português → portuguesa).
 * "-o → -a" fica de fora: "núcleo" → "núclea", "isso" → "issa" — as femininas de
 * verdade (bonita, nova) já estão no dicionário, e o plural delas vem da regra do plural.
 */
function femininesOf(w: string): string[] {
  if (/[dts]or$/.test(w) && w.length >= 6) return [`${w}a`];
  if (w.endsWith('ês') && w.length >= 6) return [`${w.slice(0, -2)}esa`];
  return [];
}

/** Base do dicionário com esta chave (a mais usada), se não for comum demais. */
function baseForms(lex: MorphLexicon, key: string, minRank = NOMINAL_MIN_RANK) {
  return (lex.formsOf(key) ?? []).filter(f => f.rank >= minRank || f.word.length >= 6);
}

/** Plural e/ou feminino de uma palavra do dicionário. */
function analyzeNominal(lex: MorphLexicon, key: string): { form: string; rank: number } | null {
  // Plural ("casas", "bonitas"), feminino ("vendedora") e os dois ("vendedoras")
  const fromBase = (baseKey: string, make: (w: string) => string[]) => {
    for (const b of baseForms(lex, baseKey)) {
      if (b.word !== b.word.toLowerCase()) continue;
      for (const f of make(b.word)) if (toKey(f) === key) return { form: f, rank: b.rank };
    }
    return null;
  };
  const tails: Array<[string, string]> = [
    ['s', ''], ['es', ''], ['ns', 'm'], ['is', 'l'], ['eis', 'el'], ['eis', 'il'], ['ois', 'ol'], ['oes', 'ao'], ['aes', 'ao'],
    ['eses', 'es'],
  ];
  if (key.endsWith('s')) {
    for (const [cut, add] of tails) {
      if (!key.endsWith(cut)) continue;
      const r = fromBase(key.slice(0, -cut.length) + add, pluralsOf);
      if (r) return r;
    }
  }
  // Feminino (e feminino plural)
  const femTails: Array<[string, string]> = [['ora', 'or'], ['oras', 'or'], ['esa', 'es'], ['esas', 'es']];
  for (const [cut, add] of femTails) {
    if (!key.endsWith(cut)) continue;
    const plural = cut.endsWith('s');
    const r = fromBase(key.slice(0, -cut.length) + add, w => {
      const fem = femininesOf(w);
      return plural ? fem.flatMap(pluralsOf) : fem;
    });
    if (r) return r;
  }
  return null;
}

/** Diminutivo, superlativo e advérbio em -mente. */
function analyzeDerived(lex: MorphLexicon, key: string): { form: string; rank: number } | null {
  const any = (k: string) => (lex.formsOf(k) ?? []).filter(f => f.word === f.word.toLowerCase());
  // -zinho: café → cafezinho, pão → pãozinho, papel → papelzinho
  let m = /^(.{2,})z(inh[oa]s?)$/.exec(key);
  if (m) {
    for (const b of any(m[1])) return { form: `${softKey(b.word)}z${m[2]}`, rank: b.rank };
  }
  // -inho: rápido → rapidinho, amigo → amiguinho, barco → barquinho, casa → casinha
  m = /^(.{2,})(inh[oa]s?)$/.exec(key);
  if (m) {
    const stem = m[1];
    const stems = [stem];
    if (stem.endsWith('qu')) stems.push(`${stem.slice(0, -2)}c`);
    if (stem.endsWith('gu')) stems.push(`${stem.slice(0, -2)}g`);
    for (const s of stems) {
      for (const v of ['o', 'a', 'e']) {
        for (const b of any(s + v)) return { form: `${softKey(b.word).slice(0, -1).replace(/c$/, 'qu').replace(/g$/, 'gu')}${m[2]}`, rank: b.rank };
      }
    }
  }
  // -íssimo: lindo → lindíssimo, rico → riquíssimo
  m = /^(.{2,})(issim[oa]s?)$/.exec(key);
  if (m) {
    const stem = m[1];
    const stems = [stem];
    if (stem.endsWith('qu')) stems.push(`${stem.slice(0, -2)}c`);
    if (stem.endsWith('gu')) stems.push(`${stem.slice(0, -2)}g`);
    for (const s of stems) {
      for (const v of ['o', 'a', 'e']) {
        for (const b of any(s + v)) {
          const head = softKey(b.word).slice(0, -1).replace(/c$/, 'qu').replace(/g$/, 'gu');
          return { form: `${head}í${m[2].slice(1)}`, rank: b.rank };
        }
      }
    }
  }
  // -mente: rápida → rapidamente, fácil → facilmente
  m = /^(.{3,})mente$/.exec(key);
  if (m) {
    for (const b of any(m[1])) if (/[aelzs]$/.test(toKey(b.word))) return { form: `${softKey(b.word)}mente`, rank: b.rank };
  }
  return null;
}

const CLITICS = new Set(['me', 'te', 'se', 'nos', 'vos', 'lhe', 'lhes', 'lo', 'la', 'los', 'las', 'o', 'a', 'os', 'as', 'no', 'na', 'nas']);
const STRESSED: Record<string, string> = { a: 'á', e: 'ê', i: 'i', o: 'ô' };

/** Com hífen: pronome depois do verbo (fazê-lo, envie-me) ou palavra composta (segunda-feira). */
function analyzeHyphen(lex: MorphLexicon, key: string, known: (w: string) => string | null): { form: string; rank: number } | null {
  const parts = key.split('-');
  if (parts.length < 2 || parts.some(p => !p)) return null;
  const last = parts[parts.length - 1];
  // "fazê-lo", "mostrá-la", "parti-lo": o infinitivo perdeu o "r"
  if (parts.length === 2 && /^l[oa]s?$/.test(last)) {
    const base = parts[0];
    const v = base.slice(-1);
    for (const inf of verbsWithKey(lex, `${base}r`)) {
      return { form: `${inf.word.slice(0, -2)}${STRESSED[v] ?? v}-${last}`, rank: inf.rank };
    }
  }
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const k = i > 0 && CLITICS.has(p) ? p : known(p);
    if (!k) return null;
    out.push(k);
  }
  return { form: out.join('-'), rank: 5000 };
}

const cache = new Map<string, { form: string; rank: number } | null>();

/** Esqueça o que foi analisado (trocou o dicionário). */
export function resetMorphPt() {
  cache.clear();
  verbCache.clear();
  conjCache.clear();
}

/**
 * A palavra (minúsculas, com ou sem acento) é uma flexão de uma palavra do
 * dicionário? Devolve como ela se escreve ("comprassemos" → "comprássemos") e a
 * posição da palavra-base na lista de frequência, ou null.
 */
export function analyzePt(lex: MorphLexicon, lower: string): { form: string; rank: number } | null {
  if (lower.length < 3) return null;
  const hit = cache.get(lower);
  if (hit !== undefined) return hit;
  const key = toKey(lower);
  let r: { form: string; rank: number } | null = null;
  if (key.includes('-')) {
    r = analyzeHyphen(lex, key, p => {
      const forms = lex.formsOf(p);
      if (forms?.length) return forms[0].word.toLowerCase();
      const m = analyzePt(lex, p);
      return m ? m.form : null;
    });
  } else if (/^[a-z]+$/.test(key)) {
    r = analyzeVerb(lex, key) ?? analyzeNominal(lex, key) ?? analyzeDerived(lex, key);
  }
  if (cache.size > CACHE_MAX * 4) cache.clear();
  cache.set(lower, r);
  return r;
}

/**
 * Formas de verbo que completam o que foi digitado ("comprarí" → "compraríamos"),
 * que não estão na lista do dicionário. A posição devolvida é a do infinitivo.
 */
export function verbCompletionsPt(lex: MorphLexicon, key: string, limit = 4): Array<{ form: string; rank: number }> {
  if (key.length < 4 || !/^[a-z]+$/.test(key)) return [];
  const out: Array<{ form: string; rank: number }> = [];
  const seen = new Set<string>();
  for (let k = key.length; k >= Math.max(3, key.length - 6) && out.length < limit; k--) {
    const stem = key.slice(0, k);
    for (const cls of ['ar', 'er', 'ir']) {
      for (const v of verbsWithKey(lex, stem + cls)) {
        for (const f of conjugated(v.word)) {
          const fk = toKey(f);
          if (fk.length <= key.length || !fk.startsWith(key) || seen.has(f) || lex.rankOf(f) !== undefined) continue;
          seen.add(f);
          out.push({ form: f, rank: v.rank });
          if (out.length >= limit) return out;
        }
      }
    }
  }
  return out;
}
