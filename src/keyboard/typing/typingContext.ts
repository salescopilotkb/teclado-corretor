/**
 * Cópia local do texto antes do cursor — de onde saem a palavra atual (para
 * as sugestões) e o "começo de frase" (para a maiúscula automática).
 *
 * Perguntar ao campo de texto a cada tecla seria lento (é uma chamada ao
 * sistema). Então o teclado atualiza a cópia sozinho a cada letra e só
 * relê o campo quando o cursor muda por fora: a pessoa tocou no meio do
 * texto, colou algo, enviou a mensagem, trocou de conversa...
 */
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { InputContext, SelectionChangeEvent } from '../../native/KeyboardBridge';

const MAX_CONTEXT = 800;
/** No iOS o aviso de mudança vem sem posição: relê depois de uma pausa. */
const RESYNC_DELAY_MS = 120;
/** O iPhone devolve no máximo este tanto do texto antes do cursor (KeyboardViewController.inputContext). */
const PARTIAL_CONTEXT = 200;

const LETTER = /[A-Za-zÀ-ÖØ-öø-ÿ]/;

// Tipos de campo do Android (EditorInfo.inputType)
const CLASS_TEXT = 0x1;
const NO_ASSIST_VARIATIONS = new Set([0x10, 0x20, 0x80, 0x90, 0xb0, 0xd0, 0xe0]); // link, e-mail, busca, senhas
/** Link, e-mail e senhas: o que se digita tem de ficar exato (sem sugestões nem correção). */
const EXACT_VARIATIONS = new Set([0x10, 0x20, 0x80, 0x90, 0xd0, 0xe0]);
/** Busca (filtro): sugere, mas não troca a palavra sozinho. */
const VARIATION_FILTER = 0xb0;
const FLAG_NO_SUGGESTIONS = 0x80000;
/** Campo de nome: cada palavra começa com maiúscula ("Joana Lima"). */
const FLAG_CAP_WORDS = 0x2000;
/**
 * Marca do KEYCON (fora das do Android) para os campos do próprio teclado, como a
 * busca: sem maiúscula automática, mas com sugestões e correção.
 */
export const NO_AUTO_CAPS = 0x1000000;

/** Variação de emoji (❤️), tom de pele (👍🏽) e tecla (1️⃣): grudam no anterior. */
const isEmojiModifier = (c: string) => {
  const cp = c.codePointAt(0) ?? 0;
  return cp === 0xfe0f || cp === 0x20e3 || (cp >= 0x1f3fb && cp <= 0x1f3ff);
};
const ZWJ = '‍';
const isRegionalIndicator = (c: string) => {
  const cp = c.codePointAt(0) ?? 0;
  return cp >= 0x1f1e6 && cp <= 0x1f1ff;
};

/**
 * Último caractere visível do texto: uma letra, ou um emoji inteiro
 * (com variação, tom de pele, junções 👨‍💼 e bandeiras 🇧🇷).
 */
export function lastGrapheme(text: string): string {
  const chars = Array.from(text);
  if (!chars.length) return '';
  const end = chars.length - 1;
  let start = end;
  const takeBase = () => {
    while (start > 0 && isEmojiModifier(chars[start])) start--;
  };
  takeBase();
  // Junções: 👨 + ZWJ + 💼
  while (start > 1 && chars[start - 1] === ZWJ) {
    start -= 2;
    takeBase();
  }
  // Bandeira = dois indicadores regionais
  if (start === end && isRegionalIndicator(chars[end])) {
    let run = 0;
    for (let i = end; i >= 0 && isRegionalIndicator(chars[i]); i--) run++;
    if (run % 2 === 0) start = end - 1;
  }
  return chars.slice(start).join('');
}

export class TypingContext {
  private before = '';
  private inputType = CLASS_TEXT;
  /** Muda a cada edição local: uma releitura antiga é descartada. */
  private version = 0;
  /** Posição conhecida do cursor (Android) e as posições que nossas edições ainda vão gerar. */
  private cursor: number | null = null;
  private expected: number[] = [];
  private resyncTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * `readContext`: de onde reler o texto (o campo do app em foco, por padrão,
   * ou um campo do próprio teclado — ver TextSink no TypingKeyboard).
   */
  constructor(
    private readonly onChange: () => void,
    private readonly readContext: () => Promise<InputContext> = () => KeyboardBridge.getInputContext(),
  ) {}

  /** Texto logo depois do cursor (relido do campo; digitar no cursor não muda). */
  private after = '';

  /**
   * Cursor no meio de uma palavra: as letras dela que ficam DEPOIS do cursor
   * ("pala|vra" → "vra"). A correção e as sugestões usam a palavra inteira.
   */
  wordTail(): string {
    if (!this.currentWord()) return '';
    const m = /^[A-Za-zÀ-ÖØ-öø-ÿ'’-]+/.exec(this.after);
    return m ? m[0] : '';
  }

  /** Primeiro caractere depois do cursor ('' no fim do texto ou quando ainda não foi relido). */
  nextChar(): string {
    return this.after.slice(0, 1);
  }

  /** A sugestão trocou a palavra inteira: o rabo dela saiu de depois do cursor. */
  dropTail(count: number) {
    this.after = this.after.slice(count);
  }

  /** Trecho sem espaço logo antes do cursor (um e-mail sendo digitado: "joao@gm"). */
  currentToken(): string {
    const m = /\S*$/.exec(this.before);
    return m ? m[0] : '';
  }

  /** Texto antes do cursor (para guardar os e-mails digitados). */
  textBefore(): string {
    return this.before;
  }

  /** Campo de senha: nada dele é guardado nem sugerido. */
  isPassword(): boolean {
    const t = this.inputType;
    const v = t & 0xff0;
    return ((t & 0xf) === CLASS_TEXT && (v === 0x80 || v === 0x90 || v === 0xe0)) || ((t & 0xf) === 0x2 && v === 0x10);
  }

  /** Campo de e-mail (o teclado sugere os e-mails guardados desde a 1ª letra). */
  isEmailField(): boolean {
    const t = this.inputType;
    const v = t & 0xff0;
    return (t & 0xf) === CLASS_TEXT && (v === 0x20 || v === 0xd0);
  }

  /** Palavra que está sendo digitada (letras logo antes do cursor). */
  currentWord(): string {
    let i = this.before.length;
    while (i > 0 && (LETTER.test(this.before[i - 1]) || this.before[i - 1] === '-')) i--;
    return this.before.slice(i).replace(/^-+/, '');
  }

  /**
   * Palavra anterior à atual, em minúsculas, para o corretor entender a frase.
   * "^" quando a atual começa a frase (campo vazio, depois de . ! ? ou de uma
   * quebra de linha); undefined quando antes dela vem outra coisa (número, link).
   */
  previousWord(): string | undefined {
    const head = this.before.slice(0, this.before.length - this.currentWord().length);
    if (head.trim() === '' || /[.!?…]\s*$/.test(head) || /\n\s*$/.test(head)) return '^';
    const m = /([A-Za-zÀ-ÖØ-öø-ÿ]+(?:-[A-Za-zÀ-ÖØ-öø-ÿ]+)*)[\s,]+$/.exec(head);
    return m ? m[1].toLowerCase() : undefined;
  }

  /**
   * Até n palavras antes da atual, na mesma frase, em minúsculas e na ordem do
   * texto (as sugestões usam para combinações de palavras, ex.: "bom dia").
   */
  previousWords(n: number): string[] {
    const head = this.before.slice(0, this.before.length - this.currentWord().length);
    const sentence = head.split(/[.!?…\n]/).pop() ?? '';
    const words = sentence.toLowerCase().match(/[a-zà-öø-ÿ]+(?:-[a-zà-öø-ÿ]+)*/g) ?? [];
    return words.slice(-n);
  }

  /**
   * Palavras já escritas no campo, também nas frases anteriores (até n, sem
   * repetir, as mais recentes): nome do cliente, produto, assunto da conversa.
   * As sugestões dão preferência a elas.
   */
  recentWords(n: number): string[] {
    const head = this.before.slice(0, this.before.length - this.currentWord().length);
    const words = head.toLowerCase().match(/[a-zà-öø-ÿ]{3,}(?:-[a-zà-öø-ÿ]+)*/g) ?? [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (let i = words.length - 1; i >= 0 && out.length < n; i--) {
      if (seen.has(words[i])) continue;
      seen.add(words[i]);
      out.push(words[i]);
    }
    return out;
  }

  /** A palavra atual começa a frase (maiúscula ali é só a automática, não um nome). */
  wordStartsSentence(): boolean {
    return this.previousWord() === '^';
  }

  /** O texto logo antes do cursor termina com `text`? */
  endsWith(text: string): boolean {
    return this.before.endsWith(text);
  }

  /** Último caractere antes do cursor ('' se o campo está vazio). */
  lastChar(): string {
    return this.before.slice(-1);
  }

  /**
   * Começo de mensagem, de linha ou de frase (depois de . ! ?) → maiúscula.
   * Em campo de nome, também o começo de cada palavra.
   */
  atSentenceStart(): boolean {
    if (!this.allowsAutoCapital() || (this.inputType & NO_AUTO_CAPS) !== 0) return false;
    const b = this.before;
    if ((this.inputType & FLAG_CAP_WORDS) !== 0 && /(^|\s)$/.test(b)) return true;
    return b.trim() === '' || /[.!?…]\s+$/.test(b) || /\n\s*$/.test(b);
  }

  /** E-mail, link e senha não ganham maiúscula automática. */
  allowsAutoCapital(): boolean {
    const t = this.inputType;
    if (t === 0) return true;
    return (t & 0xf) === CLASS_TEXT && !NO_ASSIST_VARIATIONS.has(t & 0xff0);
  }

  /**
   * Faixa de sugestões: em todo campo de texto, menos link, e-mail e senha. Vale também
   * nos campos que o app marca como "sem sugestões": muitos apps marcam assim campos
   * comuns, e o corretor sumia neles (visto no Chrome e no Instagram).
   */
  allowsSuggestions(): boolean {
    const t = this.inputType;
    if (t === 0) return true;
    return (t & 0xf) === CLASS_TEXT && !EXACT_VARIATIONS.has(t & 0xff0);
  }

  /** Correção automática (troca a palavra no espaço): como as sugestões, menos na busca. */
  allowsAutoCorrect(): boolean {
    return this.allowsSuggestions() && (this.inputType & 0xff0) !== VARIATION_FILTER;
  }

  /**
   * Aprender as palavras da pessoa: só em campos comuns. Nos marcados "sem sugestões" e
   * na busca costumam ir nomes de usuário, códigos e termos soltos.
   */
  allowsLearning(): boolean {
    return this.allowsAutoCorrect() && (this.inputType & FLAG_NO_SUGGESTIONS) === 0;
  }

  // ── Edições feitas pelo próprio teclado ───────────────────────────────

  insert(text: string) {
    this.apply(this.before + text, text.length);
  }

  /** Apaga 1 caractere (um emoji inteiro conta como 1). */
  /** ⌫: apaga o último caractere visível (um emoji composto sai inteiro, como no Android). */
  deleteOne() {
    const removed = lastGrapheme(this.before);
    this.apply(this.before.slice(0, this.before.length - removed.length), -removed.length);
  }

  /** Troca os `count` caracteres antes do cursor por `text` (sugestão escolhida). */
  replace(count: number, text: string) {
    this.apply(this.before.slice(0, this.before.length - count) + text, text.length - count);
  }

  /** Edições feitas pelo teclado (letras, espaço, apagar), nunca as do campo relido. */
  edits = 0;

  private apply(next: string, delta: number) {
    this.before = next.slice(-MAX_CONTEXT);
    this.version++;
    this.edits++;
    if (this.cursor !== null) {
      this.cursor += delta;
      this.expected.push(this.cursor);
    }
  }

  // ── Sincronização com o campo de texto ────────────────────────────────

  /** O campo atual já foi lido ao menos uma vez. */
  private read = false;

  /**
   * Teclado novo do iPhone: a frase começa depois de trocar os `count` caracteres antes do
   * cursor por `text`? (a maiúscula que vale depois do espaço que as teclas nativas digitam)
   */
  atSentenceStartAfter(count: number, text: string): boolean {
    const saved = this.before;
    this.before = saved.slice(0, saved.length - count) + text;
    try {
      return this.atSentenceStart();
    } finally {
      this.before = saved;
    }
  }

  /** Relê o campo (teclado abriu, trocou de campo ou o cursor mudou por fora). Termina com a resposta. */
  resync(): Promise<void> {
    const asked = this.version;
    return this.readContext()
      .then(ctx => {
        // Digitou enquanto a resposta vinha: a cópia local é mais nova
        if (this.version !== asked) return;
        const before = (ctx.before ?? '').slice(-MAX_CONTEXT);
        const after = ctx.after ?? '';
        const inputType = ctx.inputType ?? CLASS_TEXT;
        // O campo está como a cópia local (o iPhone avisa até das nossas letras, e devolve só
        // o fim do texto): nada a refazer, nem maiúscula nem sugestões
        const same = before === this.before || (before.length >= PARTIAL_CONTEXT && this.before.endsWith(before));
        if (same && this.read && after === this.after && inputType === this.inputType) return;
        this.read = true;
        if (!same) this.before = before;
        this.after = after;
        this.inputType = inputType;
        this.onChange();
      })
      .catch(() => {});
  }

  /** Campo novo (o teclado abriu): esquece o que sabia do campo anterior. */
  reset(): Promise<void> {
    this.read = false;
    this.before = '';
    this.after = '';
    this.cursor = null;
    this.expected = [];
    this.version++;
    return this.resync();
  }

  /** Aviso do sistema de que o cursor mudou. */
  onSelectionChange(e: SelectionChangeEvent) {
    if (typeof e.start !== 'number') {
      this.scheduleResync();
      return;
    }
    const at = this.expected.indexOf(e.start);
    if (at >= 0) {
      // Foi uma edição nossa: nada a reler
      this.expected.splice(0, at + 1);
      return;
    }
    // Cursor andou por fora (toque no texto, colar, enviar a mensagem)
    this.cursor = e.start;
    this.expected = [];
    this.scheduleResync();
  }

  private scheduleResync() {
    if (this.resyncTimer) clearTimeout(this.resyncTimer);
    this.resyncTimer = setTimeout(() => {
      this.resyncTimer = null;
      this.resync();
    }, RESYNC_DELAY_MS);
  }

  dispose() {
    if (this.resyncTimer) clearTimeout(this.resyncTimer);
  }
}
