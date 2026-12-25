import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent, NativeTouchEvent } from 'react-native';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { ClipInfo, InputContext, NativeKeyEvent, NativeKeysState } from '../../native/KeyboardBridge';
import { makeStyles, onCoralText, radius, useColors } from '../theme';
import { isKnownWord, lexiconSnapshot, predictNext, prepareLexicon, suggest, warmLexicon } from '../typing/lexicon';
import type { Suggestions } from '../typing/lexicon';
import { acceptWord, flushUserWords, isElongated, learnWord, reloadUserWords } from '../typing/userWords';
import { autocorrectOn, suggestionsOn, syncUserWordsOwner } from '../typing/userWordsStore';
import { autoCapsOn, clipPreviewOn, doubleSpaceOn, keyFontScale, keyTapFeedback, nativeKeysOn, signature, tapFeedbackConfig } from '../keyboardSettings';
import type { TapSound } from '../keyboardSettings';
import { storage } from '../../storage/storage';
import { resolveLetter } from '../typing/keyResolver';
import { emailPrefix, rememberEmailsIn, suggestEmail } from '../typing/emailMemory';
import type { KeyRect } from '../typing/keyResolver';
import { TypingContext } from '../typing/typingContext';
import { createDeleteRepeater } from '../utils/deleteRepeater';
import { cancelIdle, noteTyping, runWhenIdle } from '../utils/idle';
import { recordKeyMs, sampleKey, setKeyEngine } from '../utils/keyboardPerf';
import { refreshSystemLexicon } from '../utils/systemLexiconSync';
import { shortcutFor } from '../typing/systemLexicon';
import type { IconName } from './Icon';
import { Icon, iconShapes } from './Icon';
import { enterIconColor, KeyFace, iphoneKeyColors, pressedColor } from './KeyFace';
import { NativeKeys, nativeKeysAvailable } from './NativeKeys';
import type { NativeKeysConfig } from './NativeKeys';
import { LANGUAGES, getTypingLanguage, t, onTypingLanguageChange } from '../../i18n';
import type { Lang } from '../../i18n';
import { useLanguage } from '../../i18n/useLanguage';
import { EmojiPanel } from './EmojiPanel';
import { SuggestionBar } from './SuggestionBar';
import { useCompactKeyboard } from '../hooks/useCompactKeyboard';
import type { SuggestionBarHandle, SuggestionItem } from './SuggestionBar';

/**
 * Teclado de digitação próprio (QWERTY pt-BR).
 *
 * Toques: um único "ouvinte" cobre todas as teclas e acompanha cada dedo
 * separadamente. Antes cada tecla era um botão, e o React Native só deixa um
 * botão "dono" do toque por vez: digitando rápido, a tecla seguinte era
 * apertada antes de soltar a anterior e se perdia. Agora:
 *  - um toque novo confirma na hora a tecla anterior que ainda estava presa
 *    (ordem garantida, nada se perde);
 *  - a tecla é decidida pelo ponto onde o dedo encostou, com a "tecla
 *    invisível" ajustada pela palavra (ver typing/keyResolver);
 *  - as teclas não se redesenham a cada letra (só a barra de sugestões e o
 *    destaque da tecla apertada).
 *
 * Modos: letras, números (?123) e símbolos (=\<). Shift: um toque = próxima
 * letra maiúscula; dois toques rápidos = caps lock. Maiúscula automática no
 * começo da mensagem e depois de . ! ?. Nos números e símbolos o teclado
 * continua neles; o apóstrofo e o espaço voltam para as letras. Dois espaços
 * seguidos viram ". ". 😊 abre os emojis (ao lado da vírgula).
 * Segurar uma vogal (ou c/n) abre os acentos acima da tecla: arraste o dedo
 * até o escolhido e solte (soltar fecha a opção); o "ç" fica no "c".
 *
 * Corretor: as sugestões levam em conta a palavra anterior da frase; logo
 * depois do espaço aparecem as próximas palavras prováveis. Ao apertar espaço
 * ou pontuação com uma palavra errada, ela é corrigida sozinha; ⌫ logo em
 * seguida desfaz a correção (e o teclado não insiste naquela palavra). Segurar ⌫ apaga continuamente.
 */

type Mode = 'alpha' | 'numeric' | 'symbols';
type ShiftState = 'off' | 'once' | 'lock';

const ROWS: Record<Mode, [string[], string[], string[]]> = {
  alpha: [
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
    // Sem "ç": fica ao segurar o "c" (ACCENTS). A fileira fica centralizada (ver rowInset)
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
    ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
  ],
  numeric: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['@', '#', '$', '%', '&', '-', '+', '(', ')', '/'],
    ['*', '"', "'", ':', ';', '!', '?'],
  ],
  symbols: [
    ['~', '`', '|', '^', '_', '=', '{', '}', '[', ']'],
    ['<', '>', '€', '£', '¥', '¢', '§', '°', '«', '»'],
    ['·', '©', '®', '™', '¶', '¿', '¡'],
  ],
};

const ACCENTS: Record<string, string[]> = {
  a: ['á', 'à', 'â', 'ã', 'ä'],
  e: ['é', 'è', 'ê', 'ë'],
  i: ['í', 'ì', 'î', 'ï'],
  o: ['ó', 'ò', 'ô', 'õ', 'ö'],
  u: ['ú', 'ù', 'û', 'ü'],
  c: ['ç'],
  n: ['ñ'],
};

type KeyAction =
  | { t: 'char'; v: string }
  | { t: 'shift' }
  | { t: 'delete' }
  | { t: 'mode'; to: Mode }
  | { t: 'space' }
  | { t: 'emoji' }
  | { t: 'enter' };

type KeyKind = 'char' | 'func' | 'space' | 'enter';

interface KeyDef {
  id: string;
  label: string;
  icon?: IconName;
  kind: KeyKind;
  flex: number;
  action: KeyAction;
  /** Letra base (minúscula) — usada pela "tecla invisível" e pelos acentos. */
  letter?: string;
}

/** Largura de toda fileira, em teclas: a mais cheia (q…p) tem 10. */
const ROW_UNITS = 10;

/**
 * Respiro de cada lado de uma fileira mais curta, em teclas (a…l: 9 teclas →
 * meia tecla de cada lado), para as teclas ficarem centralizadas e do mesmo
 * tamanho das de cima.
 */
function rowInset(row: KeyDef[]): number {
  const total = row.reduce((sum, k) => sum + k.flex, 0);
  return total < ROW_UNITS ? (ROW_UNITS - total) / 2 : 0;
}

/** Espaço entre as linhas de teclas (teclas retangulares, como no teclado do Android). */
const ROW_GAP = 9;
const KEY_GAP = 5;
const LONG_PRESS_MS = 350;
/** Dois toques no shift dentro deste tempo travam as maiúsculas. */
const DOUBLE_TAP_MS = 350;
const DOUBLE_SPACE_MS = 450;

/** Ao abrir o teclado, a prévia da cópia aparece se ela tem até 5 minutos (cópia nova: sempre). */
const CLIP_FRESH_MS = 5 * 60 * 1000;
/** A cópia que a pessoa já colou ou dispensou (ou começou a digitar por cima): não volta. */
let dismissedClipAt = 0;
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 60;
/** Trava de segurança: nenhuma repetição do ⌫ dura mais que isso. */
const MAX_REPEAT_MS = 30_000;
/** Pontuação que "puxa" o espaço automático da sugestão ("palavra ." → "palavra. "). */
const SNAP_PUNCTUATION = '.,!?;:';
/** Fim de palavra (letra, número, fecha aspas/parênteses): dois espaços depois dele viram ". ". */
const WORD_END = /[A-Za-zÀ-ÖØ-öø-ÿ0-9)"'”’]/;

/** Dedos que mudaram; no mouse (versão web no computador) o próprio evento. */
function pointsOf(e: GestureResponderEvent): NativeTouchEvent[] {
  const changed = e.nativeEvent.changedTouches;
  return changed && changed.length ? Array.from(changed) : [e.nativeEvent];
}

const isLetter = (c: string) => /^[a-zà-ÿç]$/i.test(c);

/**
 * Segurar o espaço e arrastar anda com o cursor no campo ("modo cursor", como um
 * trackpad): depois de CURSOR_START px para o lado (ou CURSOR_START_V para cima/baixo)
 * o espaço não é mais digitado, as teclas ficam vazias (o teclado inteiro vira área
 * de arrastar) e o dedo anda livre, como um mouse: devagar, cada CURSOR_STEP px na
 * horizontal = 1 caractere e cada CURSOR_LINE_STEP px na vertical = 1 linha; rápido,
 * anda mais (aceleração). O dedo pode sair do teclado e subir pela tela: continua andando.
 */
const CURSOR_START = 14;
const CURSOR_STEP = 9;
const CURSOR_START_V = 20;
const CURSOR_LINE_STEP = 26;
/** Aceleração: abaixo desta velocidade (px/ms) anda 1 para 1; acima, cresce até CURSOR_MAX_GAIN. */
const CURSOR_SLOW = 0.25;
const CURSOR_FAST = 1.6;
const CURSOR_MAX_GAIN = 3;

/** Teclas com menos que isto entre elas são uma "rajada": a barra espera a última. */
const BURST_MS = 120;
/** Confere de novo onde o teclado está na tela, no máximo a cada tanto. */
const REMEASURE_MS = 1500;
/** Espera da barra numa rajada (imperceptível, e poupa as contas das letras do meio). */
const BAR_DELAY_BURST_MS = 40;
/** Pausa antes da busca ampla (erros de várias letras): é a conta mais pesada. */
const FULL_SUGGEST_DELAY_MS = 140;
/** Nas teclas nativas a letra não espera o JS: a busca ampla vem logo, para a correção estar pronta no espaço. */
const FULL_SUGGEST_DELAY_NATIVE_MS = 45;
/** Modo cursor: no máximo um "tique" de vibração a cada tanto (deslizar rápido não inunda a ponte). */
const CURSOR_TICK_MS = 25;
/** Um pedido de mover o cursor que não respondeu em tanto tempo não segura os próximos. */
const CURSOR_STUCK_MS = 120;

/** Palavras da frase que o corretor lê para entender o contexto (antes eram 5). */
const CONTEXT_WORDS = 12;
/** Palavras já escritas na conversa que ganham preferência (nome do cliente, produto). */
const RECENT_WORDS = 40;

// O que o teclado aprende fica no aparelho, no mesmo armazenamento do app e do teclado
// (ligado em userWordsStore, que a tela "Configurações do teclado" também usa)

/**
 * As 3 casas da barra:
 *  - palavra certa: [opção] [a digitada, em destaque] [opção];
 *  - com correção automática: [a digitada] [a correção, em destaque] [opção];
 *  - desconhecida sem correção: [“a digitada”] [sugestões].
 * A separação de palavras coladas ("para da") vai sempre à esquerda, e a
 * digitada continua na barra para ser mantida.
 */
function barItems(word: string, known: boolean, r: Suggestions): SuggestionItem[] {
  const typed: SuggestionItem = { text: word, literal: true, correct: known };
  const others = r.words.filter(w => w !== r.autocorrect).map(text => ({ text, literal: false }));
  const split: SuggestionItem | null = r.split ? { text: r.split, literal: false } : null;
  let items: Array<SuggestionItem | null | undefined>;
  if (r.autocorrect) {
    const fix = { text: r.autocorrect, literal: false, best: true };
    items = split ? [split, fix, typed] : [typed, fix, others[0]];
  } else if (known) {
    items = [split ?? others[0], { ...typed, best: true }, split ? others[0] : others[1]];
  } else {
    items = split ? [split, typed, others[0]] : [r.words.length ? typed : null, ...others];
  }
  return items.filter((i): i is SuggestionItem => !!i).slice(0, 3);
}

function buildRows(mode: Mode, shift: ShiftState, typingLang: Lang): KeyDef[][] {
  const upper = mode === 'alpha' && shift !== 'off';
  const charKey = (c: string): KeyDef => {
    const v = upper ? c.toUpperCase() : c;
    return { id: `c:${c}`, label: v, kind: 'char', flex: 1, action: { t: 'char', v }, letter: isLetter(c) ? c : undefined };
  };
  const [r1, base2, r3] = ROWS[mode];
  // Espanhol: "ñ" na ponta da 2ª fileira, como nos teclados de lá
  const r2 = mode === 'alpha' && typingLang === 'es' ? [...base2, 'ñ'] : base2;
  const third: KeyDef =
    mode === 'alpha'
      ? { id: 'shift', label: '⇧', icon: shift === 'lock' ? 'capsLock' : 'shift', kind: 'func', flex: 1.5, action: { t: 'shift' } }
      : {
          id: 'mode-sym',
          label: mode === 'numeric' ? '=\\<' : '?123',
          kind: 'func',
          flex: 1.5,
          action: { t: 'mode', to: mode === 'numeric' ? 'symbols' : 'numeric' },
        };
  return [
    r1.map(charKey),
    r2.map(charKey),
    [third, ...r3.map(charKey), { id: 'delete', label: '⌫', icon: 'apagar', kind: 'func', flex: 1.5, action: { t: 'delete' } }],
    [
      {
        id: 'mode-main',
        label: mode === 'alpha' ? '?123' : 'ABC',
        kind: 'func',
        flex: 1.5,
        action: { t: 'mode', to: mode === 'alpha' ? 'numeric' : 'alpha' },
      },
      { id: 'comma', label: ',', kind: 'char', flex: 1, action: { t: 'char', v: ',' } },
      // Emojis (painel com os emojis do próprio celular)
      { id: 'emoji', label: '😊', icon: 'emoji', kind: 'func', flex: 1, action: { t: 'emoji' } },
      // O nome do idioma de digitação no espaço (segurar e arrastar anda com o cursor)
      { id: 'space', label: SPACE_LABEL[typingLang] ?? LANGUAGES.find(l => l.id === typingLang)?.label ?? '', kind: 'space', flex: 4, action: { t: 'space' } },
      { id: 'dot', label: '.', kind: 'char', flex: 1, action: { t: 'char', v: '.' } },
      { id: 'enter', label: '↵', icon: 'enter', kind: 'enter', flex: 1.5, action: { t: 'enter' } },
    ],
  ];
}

/** Números e símbolos na ordem do teclado do iPhone (a mão já sabe onde está cada um). */
const IPHONE_ROWS: Record<'numeric' | 'symbols', [string[], string[]]> = {
  numeric: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
    ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ],
  symbols: [
    ['[', ']', '{', '}', '#', '%', '^', '*', '+', '='],
    ['_', '\\', '|', '~', '<', '>', '€', '£', '¥', '•'],
  ],
};
const IPHONE_PUNCTUATION = ['.', ',', '?', '!', "'"];

/**
 * As fileiras das teclas nativas: as mesmas teclas nos mesmos lugares do teclado do iPhone
 * (123, emoji, barra de espaço larga e retorno; ponto e vírgula nos números).
 */
function buildIphoneRows(mode: Mode, typingLang: Lang): KeyDef[][] {
  const char = (c: string, flex = 1): KeyDef => ({ id: `c:${c}`, label: c, kind: 'char', flex, action: { t: 'char', v: c } });
  const [, , classicThird] = buildRows(mode, 'off', typingLang);
  const remove = classicThird[classicThird.length - 1];
  const top =
    mode === 'alpha'
      ? buildRows(mode, 'off', typingLang).slice(0, 3)
      : [
          IPHONE_ROWS[mode][0].map(c => char(c)),
          IPHONE_ROWS[mode][1].map(c => char(c)),
          [
            { ...classicThird[0], label: mode === 'numeric' ? '#+=' : '123' },
            ...IPHONE_PUNCTUATION.map(c => char(c, 1.4)),
            remove,
          ],
        ];
  return [
    ...top,
    [
      { id: 'mode-main', label: mode === 'alpha' ? '123' : 'ABC', kind: 'func', flex: 1.25, action: { t: 'mode', to: mode === 'alpha' ? 'numeric' : 'alpha' } },
      { id: 'emoji', label: '😊', icon: 'emoji', kind: 'func', flex: 1.25, action: { t: 'emoji' } },
      { id: 'space', label: '', kind: 'space', flex: 5, action: { t: 'space' } },
      { id: 'enter', label: '↵', icon: 'enter', kind: 'enter', flex: 2.5, action: { t: 'enter' } },
    ],
  ];
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ActiveTouch {
  key: KeyDef;
  /** Já agiu (shift/⌫ agem ao encostar; letras ao soltar ou no toque seguinte). */
  done: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** Segurando uma letra: opções de acento abertas acima dela. */
  accent?: AccentSession;
  /** Espaço: de onde o dedo partiu e quantos caracteres (e linhas) o cursor já andou. */
  cursor?: {
    startX: number;
    startY: number;
    moved: number;
    lines: number;
    active: boolean;
    /** Onde o dedo estava no último movimento (o cursor anda pelo quanto ele andou desde então). */
    lastX: number;
    lastY: number;
    lastAt: number;
    /** Sobra de caractere/linha ainda não andada (o cursor anda fino, sem degraus fixos). */
    restX: number;
    restY: number;
  };
}

interface AccentSession {
  options: string[];
  /** Opção sob o dedo (0 = a própria letra). */
  index: number;
  /** Onde começa a fileira de opções e a largura de cada uma (área das teclas). */
  x0: number;
  optW: number;
}

/**
 * O que a correção automática faria agora (sem fazer): trocar os `count` caracteres antes
 * do cursor pela palavra certa, e as palavras para aprender quando o espaço entrar.
 * O teclado novo do iPhone recebe isto antes do espaço e o faz sozinho, na hora.
 */
interface AutocorrectPlan {
  edit: { count: number; original: string; fixed: string } | null;
  learn: Array<[word: string, prev: string | undefined]>;
}

/** Teclas nativas: ids dos espaços prontos (o espaço que entrou diz qual foi). */
let spacePlanIds = 0;
/** Dicionário já mandado às teclas nativas (o idioma). */
let nativeLexiconLang: string | null = null;

/** Enter (as teclas nativas mandam o enter para o JS). */
const ENTER_KEY: KeyDef = { id: 'enter', label: '↵', icon: 'enter', kind: 'enter', flex: 1.5, action: { t: 'enter' } };
/** Ícones que as teclas nativas desenham. */
const NATIVE_ICONS: IconName[] = ['shift', 'capsLock', 'apagar', 'enter', 'emoji', 'globo'];

/** Última correção automática, para o ⌫ logo em seguida desfazer. */
interface LastFix {
  original: string;
  fixed: string;
  /** O que entrou depois da palavra (espaço ou pontuação). */
  trail: string;
}

/**
 * Para onde vai o que é digitado. Padrão: o campo do app em foco (WhatsApp...).
 * Os formulários do teclado (CRM, agenda) passam o próprio campo: o teclado do
 * sistema não pode usar TextInput sem roubar o foco da conversa.
 */
export interface TextSink {
  insertText(text: string): Promise<boolean>;
  /** false = não havia nada para apagar (para a repetição do ⌫). */
  deleteBackward(): Promise<boolean>;
  replaceTextBeforeCursor(count: number, text: string): Promise<boolean>;
  sendEnter(): Promise<boolean>;
  getInputContext(): Promise<InputContext>;
  /** Anda com o cursor (negativo = para a esquerda), em caracteres. */
  moveCursor?(offset: number): Promise<boolean>;
  /** Sobe (negativo) ou desce linhas, mantendo a coluna. */
  moveCursorLines?(lines: number): Promise<boolean>;
  /** Campo do próprio teclado: avisa quando o cursor muda por fora (toque entre as letras, colar). */
  onSelectionChange?(cb: () => void): () => void;
}

interface Props {
  /** Sem sink, digita no app em foco. */
  sink?: TextSink;
  /** Campo de número (preço, telefone): abre já nos números. */
  initialMode?: 'alpha' | 'numeric';
}

export function TypingKeyboard({ sink, initialMode = 'alpha' }: Props = {}) {
  const styles = useStyles();
  // Lido nos toques (fora do ciclo do React): sempre o sink atual
  const out = useRef<TextSink>(sink ?? KeyboardBridge);
  out.current = sink ?? KeyboardBridge;
  const internal = !!sink;
  const [mode, setModeState] = useState<Mode>(initialMode);
  const [shift, setShiftState] = useState<ShiftState>('off');

  /**
   * iPhone, TESTE (Configurações do teclado › "Teclado novo"): as letras são as teclas
   * nativas (NativeKeys). Elas mandam cada tecla (onNativeKey) e o JS responde com o
   * estado dele (sendHint). Conferido de novo cada vez que o teclado abre.
   */
  const canNative = Platform.OS === 'ios' && !internal && KeyboardBridge.isIosKeyboard && nativeKeysAvailable();
  const [nativeKeys, setNativeMode] = useState(() => canNative && nativeKeysOn());
  const nativeRef = useRef(nativeKeys);
  nativeRef.current = nativeKeys;

  // Os toques chegam fora do ciclo do React: o estado atual fica também em refs
  const modeRef = useRef<Mode>(initialMode);
  const shiftRef = useRef<ShiftState>('off');
  const lastShiftTap = useRef(0);
  const lastSpaceAt = useRef(0);
  /**
   * O espaço antes do cursor é "automático": entrou com a sugestão escolhida ('pick')
   * ou com a correção automática ('fix'). A pontuação logo depois gruda na palavra
   * ("palavra ." → "palavra. "), e depois da sugestão um espaço a mais é engolido
   * (como no iPhone: nada de espaço duplo).
   */
  const autoSpace = useRef<null | 'pick' | 'fix'>(null);
  const lastFix = useRef<LastFix | null>(null);
  /** Palavras que a pessoa desfez a correção: não corrige de novo (nesta sessão). */
  const keepAsTyped = useRef(new Set<string>());
  /** Depois de ⌫ apagar o espaço de uma correção: a palavra digitada, para oferecer "entre aspas". */
  const revertOffer = useRef<{ original: string; fixed: string } | null>(null);

  // Só redesenha quando muda: a cada letra o shift é conferido, e um setState à toa
  // redesenhava o teclado inteiro
  // Teclado novo: as teclas nativas desenham o modo e o shift (nada a redesenhar aqui)
  const setMode = useCallback((m: Mode) => {
    if (modeRef.current === m) return;
    modeRef.current = m;
    if (!nativeRef.current) setModeState(m);
  }, []);
  const setShift = useCallback((s: ShiftState) => {
    if (shiftRef.current === s) return;
    shiftRef.current = s;
    if (!nativeRef.current) setShiftState(s);
  }, []);
  // Voltou ao clássico: as teclas do React mostram o modo e o shift de agora
  useEffect(() => {
    if (nativeKeys) return;
    setModeState(modeRef.current);
    setShiftState(shiftRef.current);
  }, [nativeKeys]);

  useLanguage();
  const [fontScale, setFontScale] = useState(keyFontScale);
  /** Espaço arrastado ("modo cursor"): as teclas ficam vazias e o teclado inteiro vira área de arrastar. */
  const [trackpad, setTrackpad] = useState(false);
  /** Celular deitado: menos espaço entre as fileiras (as teclas ficam com a altura). */
  const compact = useCompactKeyboard();
  const [typingLang, setTypingLang] = useState<Lang>(getTypingLanguage);
  useEffect(() => onTypingLanguageChange(setTypingLang), []);
  const rows = useMemo(() => buildRows(mode, shift, typingLang), [mode, shift, typingLang]);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const suggestionBar = useRef<SuggestionBarHandle>(null);
  const feedback = useRef<PressFeedbackHandle>(null);
  const accentPopup = useRef<AccentPopupHandle>(null);

  /** Depois de cada edição: maiúscula automática na hora; as sugestões logo depois (updateBar). */
  const refresh = useRef(() => {});
  /** Barra de sugestões da palavra atual (roda fora do toque: ver scheduleBar). */
  const updateBar = useRef(() => {});
  /** Barra pedida para depois da tecla (cancelada se outra tecla chegar antes). */
  const barTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Sugestões completas (com a busca ampla) pedidas para depois de uma pausa. */
  const fullTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Quando foi a última edição (rajada de letras: a barra espera a rajada). */
  const lastEditAt = useRef(0);
  useEffect(() => () => {
    if (barTimer.current) clearTimeout(barTimer.current);
    if (fullTimer.current) clearTimeout(fullTimer.current);
  }, []);
  const [context] = useState(
    () => new TypingContext(() => refresh.current(), () => out.current.getInputContext()),
  );
  /** Guarda os e-mails do campo: `justTyped` = só o que acabou de ser escrito (conta um uso). */
  const rememberEmails = useRef((justTyped: boolean) => {
    if (context.isPassword()) return;
    if (justTyped) rememberEmailsIn(context.currentToken(), true);
    else rememberEmailsIn(context.textBefore().slice(-600));
  }).current;

  // ── Área de transferência (Android, digitando em outro app) ─────────────
  // Uma cópia recente aparece na faixa do corretor, SOZINHA, até a pessoa digitar
  // qualquer coisa, colar ou dispensar. Depois a faixa volta a ser só do corretor.
  const [clip, setClip] = useState<ClipInfo | null>(null);
  const clipRef = useRef<ClipInfo | null>(null);
  clipRef.current = clip;
  /** Edições do teclado quando a prévia apareceu: a próxima a esconde. */
  const clipEdits = useRef(0);
  const dismissClip = useCallback(() => {
    if (clipRef.current) dismissedClipAt = clipRef.current.at;
    clipRef.current = null;
    setClip(null);
  }, []);
  const offerClip = useCallback(
    (c: ClipInfo | null, fresh: boolean) => {
      if (!c || c.at === dismissedClipAt || !clipPreviewOn()) return;
      if (!fresh && Date.now() - c.at > CLIP_FRESH_MS) return;
      clipEdits.current = context.edits;
      setClip(c);
    },
    [context],
  );
  useEffect(() => {
    if (internal || !KeyboardBridge.canUseClipboard) return;
    const check = () => {
      KeyboardBridge.getClipboard()
        .then(c => offerClip(c, false))
        .catch(() => {});
    };
    check();
    const offShow = KeyboardBridge.onKeyboardShow(check);
    const offCopy = KeyboardBridge.onClipboard(c => offerClip(c, true));
    return () => {
      offShow();
      offCopy();
    };
  }, [internal, offerClip]);
  const pasteClip = useCallback(() => {
    dismissClip();
    KeyboardBridge.pasteClipboard()
      .catch(() => false)
      // O texto entrou por fora do teclado: relê o campo (maiúscula e sugestões certas)
      .finally(() => setTimeout(() => context.resync(), 150));
  }, [context, dismissClip]);

  /**
   * Depois de cada edição. Só o que é barato e muda a próxima tecla (maiúscula
   * automática, voltar às letras) roda aqui; as sugestões vão para depois do toque.
   * Antes a barra era calculada aqui, no meio do toque: a letra só ia para o campo
   * quando a conta terminava, e o teclado "engasgava" a cada tecla (pior no iPhone,
   * onde o JS roda sem JIT).
   */
  refresh.current = () => {
    // A pessoa digitou depois que a prévia apareceu: ela some e o corretor volta
    if (clipRef.current && context.edits !== clipEdits.current) dismissClip();
    const sentenceStart = context.atSentenceStart();
    if (shiftRef.current !== 'lock') setShift(sentenceStart && autoCapsOn() ? 'once' : 'off');
    // Campo vazio (nova mensagem ou campo limpo após envio): garante retorno ao teclado de letras
    if (modeRef.current === 'symbols' && context.lastChar() === '' && !context.currentWord()) {
      setMode('alpha');
    }
    scheduleBar();
  };

  /**
   * Pede a barra para logo depois do toque (a letra já foi para o campo). Digitando
   * rápido, espera a rajada: só a última letra calcula sugestões. Uma tecla nova
   * cancela a conta que ainda não rodou (e a busca ampla pendente).
   */
  const scheduleBar = () => {
    if (barTimer.current) clearTimeout(barTimer.current);
    if (fullTimer.current) clearTimeout(fullTimer.current);
    fullTimer.current = null;
    const now = Date.now();
    const burst = now - lastEditAt.current < BURST_MS;
    lastEditAt.current = now;
    barTimer.current = setTimeout(() => {
      barTimer.current = null;
      updateBar.current();
    }, burst ? BAR_DELAY_BURST_MS : 0);
  };

  updateBar.current = () => {
    const sentenceStart = context.atSentenceStart();
    // E-mail já digitado antes: sugere sempre, mesmo com o corretor e as sugestões
    // desligados e em campo de e-mail (só não em senha)
    const token = context.currentToken();
    const email = context.isPassword() ? undefined : suggestEmail(token, context.isEmailField());
    const emailItem: SuggestionItem[] = email ? [{ text: email, literal: false, email: true }] : [];
    // Campo que não quer sugestões, ou desligadas nas Configurações do teclado (app)
    if (!context.allowsSuggestions() || !suggestionsOn()) {
      suggestionBar.current?.show(emailItem);
      sendPlan();
      return;
    }
    // Escrevendo um e-mail no meio do texto: só a sugestão do e-mail (nada de corrigir "gm")
    if (token.includes('@')) {
      suggestionBar.current?.show(emailItem);
      sendPlan();
      return;
    }
    // Cursor no meio de uma palavra ("pala|vra"): as sugestões são para a palavra inteira
    const word = context.currentWord() + context.wordTail();
    const prev = context.previousWord();
    const contextWords = context.previousWords(CONTEXT_WORDS);
    const recent = context.recentWords(RECENT_WORDS);
    if (!word) {
      // ⌫ depois de um atalho que termina em pontuação ("omw" → "Estou a caminho!"):
      // o atalho digitado volta "entre aspas", como numa correção
      const offer = revertOffer.current;
      if (offer && revertTargetsFix(offer, word)) {
        suggestionBar.current?.show([...emailItem, { text: offer.original, literal: true, revert: true }]);
        sendPlan();
        return;
      }
      // Logo depois do espaço (ou no começo): as próximas palavras prováveis
      const last = context.lastChar();
      const atGap = last === '' || /\s/.test(last);
      const sign = signature();
      const offerSign = !!sign && (last === '' || last === '\n' || sentenceStart);
      const next = atGap && prev ? predictNext(prev, offerSign ? 2 : 3, contextWords, recent) : [];
      const cased = (w: string) => (sentenceStart && autoCapsOn() ? w.charAt(0).toUpperCase() + w.slice(1) : w);
      const items: SuggestionItem[] = next.map(text => ({ text: cased(text), literal: false }));
      suggestionBar.current?.show(offerSign ? [{ text: sign, literal: false, signature: true }, ...items] : items);
      sendPlan();
      return;
    }
    // ⌫ logo depois de uma correção: a palavra digitada volta "entre aspas" na frente,
    // para a pessoa escolher (só assim ela volta e entra no dicionário)
    const offer = revertOffer.current;
    // Palavras separadas ("queroestar" → "quero estar"): a palavra atual é só a última parte
    if (offer && (!revertTargetsFix(offer, word) || context.wordTail())) revertOffer.current = null;
    const revertItem: SuggestionItem[] = revertOffer.current ? [{ text: revertOffer.current.original, literal: true, revert: true }] : [];
    // Atalho de uma substituição de texto do iPhone: o texto dela vai na frente
    const expansion = shortcutFor(token);
    const shortcutItem: SuggestionItem[] = expansion ? [{ text: expansion, literal: false }] : [];
    const show = (r: Suggestions) =>
      suggestionBar.current?.show(
        [
          ...emailItem,
          ...shortcutItem,
          ...revertItem,
          ...barItems(word, isKnownWord(word), r).filter(i => !(revertItem.length && i.literal) && i.text !== expansion),
        ].slice(0, 3),
      );
    // Barra rápida (erros simples); a busca ampla (erros de várias letras) só depois
    // de uma pausa, para nunca segurar a próxima tecla. O espaço reaproveita a conta
    const quick = suggest(word, 3, prev, true, contextWords, recent);
    show(quick);
    if (quick.partial) {
      // Teclado novo: o espaço pronto espera a busca ampla (a correção vem dela)
      fullTimer.current = setTimeout(() => {
        fullTimer.current = null;
        if (context.currentWord() + context.wordTail() !== word) return;
        show(suggest(word, 3, prev, false, contextWords, recent));
        sendPlan();
      }, nativeKeys ? FULL_SUGGEST_DELAY_NATIVE_MS : FULL_SUGGEST_DELAY_MS);
    } else sendPlan();
  };

  /**
   * A pessoa terminou a palavra: conta o uso das palavras conhecidas (ordem das
   * sugestões, próxima palavra). Palavra desconhecida não conta: erro repetido não
   * vira palavra "certa" (ver userWords).
   */
  const learn = (word: string, prev: string | undefined) => {
    if (context.allowsLearning()) learnWord(getTypingLanguage(), word, prev, isKnownWord(word));
  };

  /** Tocou na palavra "entre aspas": ela passa a ser certa (menos as alongadas, "Boaaaa"). */
  const accept = (word: string, prev: string | undefined) => {
    if (context.allowsLearning()) acceptWord(getTypingLanguage(), word, prev);
  };

  /**
   * Correção automática antes do espaço ou da pontuação (`trail`). Não mexe em
   * palavras que a pessoa já desfez. Vale também para "?" e "!" (que ficam nos
   * números): a palavra antes deles foi digitada nas letras. A palavra corrigida
   * e o `trail` entram numa só edição, com o cursor logo depois (nunca espaço a
   * menos ou a mais).
   */
  const planAutocorrect = (): AutocorrectPlan => {
    const none: AutocorrectPlan = { edit: null, learn: [] };
    if (!context.allowsAutoCorrect()) return none;
    const token = context.currentToken();
    // Substituição de texto do iPhone ("obg" → "obrigado", Ajustes › Teclado): como no
    // teclado da Apple, vale mesmo com a correção desligada. ⌫ logo depois oferece o atalho de volta
    const expansion = !context.wordTail() && !keepAsTyped.current.has(token.toLowerCase()) ? shortcutFor(token) : undefined;
    if (expansion) return { edit: { count: token.length, original: token, fixed: expansion }, learn: [] };
    // E-mail (com @, ou o começo de um e-mail guardado): fica como a pessoa escreveu
    if (token.includes('@') || suggestEmail(token, false)) return none;
    // Desligada nas Configurações do teclado (app): só aprende, não troca a palavra
    if (!autocorrectOn()) {
      const typed = context.currentWord();
      return { edit: null, learn: typed ? [[typed, context.previousWord()]] : [] };
    }
    const word = context.currentWord();
    if (!word) return none;
    // Espaço no meio de uma palavra: a pessoa está separando, não terminando a palavra
    if (context.wordTail()) return none;
    const prev = context.previousWord();
    // Alongada de propósito ("Boaaaa", "kkkkk"): fica como a pessoa escreveu
    if (isElongated(word)) return none;
    // Mantida pela pessoa, ou com maiúscula no meio da frase (nome, apelido): fica como está
    if (keepAsTyped.current.has(word.toLowerCase()) || (word[0] !== word[0].toLowerCase() && !context.wordStartsSentence())) {
      return { edit: null, learn: [[word, prev]] };
    }
    const contextWords = context.previousWords(CONTEXT_WORDS);
    const { autocorrect } = suggest(word, 3, prev, false, contextWords, context.recentWords(RECENT_WORDS));
    if (!autocorrect || autocorrect === word) return { edit: null, learn: [[word, prev]] };
    // Separação ("quero estar"): conta cada parte e o par, para a próxima vez já saber
    const learnParts: AutocorrectPlan['learn'] = [];
    let before = prev;
    for (const part of autocorrect.split(' ')) {
      learnParts.push([part, before]);
      before = part.toLowerCase();
    }
    return { edit: { count: word.length, original: word, fixed: autocorrect }, learn: learnParts };
  };

  /**
   * Faz o que o plano diz: a palavra corrigida e o `trail` entram numa só edição.
   * `applied`: as teclas nativas (teclado novo) já trocaram no campo; só a cópia local muda.
   */
  const commitAutocorrect = (plan: AutocorrectPlan, trail: string, applied = false): boolean => {
    const edit = plan.edit;
    if (edit) {
      if (!applied) out.current.replaceTextBeforeCursor(edit.count, edit.fixed + trail);
      context.replace(edit.count, edit.fixed + trail);
      lastFix.current = { original: edit.original, fixed: edit.fixed, trail };
    }
    for (const [w, prev] of plan.learn) learn(w, prev);
    return !!edit;
  };

  const applyAutocorrect = (trail: string): boolean => commitAutocorrect(planAutocorrect(), trail);

  /**
   * A oferta de desfazer ainda vale para o que está antes do cursor (`word` = palavra
   * atual)? Vale a palavra corrigida, a última parte de uma separação ("quero estar")
   * e o fim de um atalho, mesmo com pontuação ("Estou a caminho!").
   */
  const revertTargetsFix = (offer: { fixed: string }, word: string) =>
    offer.fixed === word || (offer.fixed.endsWith(word) && context.endsWith(offer.fixed));

  /**
   * ⌫ logo depois de uma correção automática: apaga só o espaço (ou a pontuação). A
   * palavra corrigida FICA — antes ela voltava ao erro e o erro virava palavra certa.
   * A digitada aparece "entre aspas" na barra: tocar nela é que desfaz a correção.
   */
  const undoAutocorrect = (): boolean => {
    const fix = lastFix.current;
    lastFix.current = null;
    if (!fix || !fix.trail || !context.endsWith(fix.fixed + fix.trail)) return false;
    out.current.replaceTextBeforeCursor(fix.trail.length, '');
    context.replace(fix.trail.length, '');
    revertOffer.current = { original: fix.original, fixed: fix.fixed };
    return true;
  };

  // O que aprendeu vai para o aparelho ao fechar o teclado (e ao sair desta tela)
  useEffect(() => {
    const off = KeyboardBridge.onKeyboardHide(() => {
      rememberEmails(false);
      flushUserWords();
    });
    return () => {
      off();
      rememberEmails(false);
      flushUserWords();
    };
  }, [rememberEmails]);

  // Dicionário montado logo depois de abrir, em fatias (as primeiras letras não esperam)
  useEffect(() => {
    if (!internal) refreshSystemLexicon();
    const cancel = prepareLexicon(() => {
      refresh.current();
      runWhenIdle('warmLexicon', warmLexicon, 500);
    });
    return () => {
      cancel();
      cancelIdle('warmLexicon');
    };
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode, setMode]);

  // Contexto do campo: ao abrir, ao trocar de campo e quando o cursor muda por fora
  useEffect(() => {
    holdHints(context.reset());
    // Campo do próprio teclado: só o cursor muda por fora (toque entre as letras, colar)
    if (internal) {
      const off = out.current.onSelectionChange?.(() => context.onSelectionChange({}));
      return () => {
        off?.();
        context.dispose();
      };
    }
    const offShow = KeyboardBridge.onKeyboardShow(e => {
      // O app pode ter mudado o "Meu dicionário" (ou a conta) com o teclado fechado: relê
      syncUserWordsOwner();
      reloadUserWords();
      // iPhone: nomes da agenda e substituições de texto (de 5 em 5 minutos, fora da digitação)
      refreshSystemLexicon();
      setFontScale(keyFontScale());
      // Trocou de campo: guarda os e-mails do campo anterior antes de reler
      rememberEmails(false);
      // Teclado novo: as teclas nativas esperam o campo novo ser lido
      holdHints(context.reset());
      setEmojiOpen(false);
      // Se o campo for numérico no Android (telefone/números), abre em numeric; senão, SEMPRE letras (alpha)
      const isNumericField = !!(e?.inputType && ((e.inputType & 0xf) === 0x2 || (e.inputType & 0xf) === 0x3));
      setMode(isNumericField ? 'numeric' : (initialMode ?? 'alpha'));
    });
    const offHide = KeyboardBridge.onKeyboardHide(() => {
      setEmojiOpen(false);
      setMode(initialMode ?? 'alpha');
    });
    const offSel = KeyboardBridge.onSelectionChange(e => context.onSelectionChange(e));
    return () => {
      offShow();
      offHide();
      offSel();
      context.dispose();
    };
  }, [context, initialMode, internal, setMode]);

  // ── Ações ────────────────────────────────────────────────────────────

  const typeText = useCallback(
    // applied: teclado novo, a letra já entrou no campo (as teclas nativas só mandam direto letra comum)
    (v: string, applied = false) => {
      const lastIsAutoSpace = autoSpace.current !== null && context.lastChar() === ' ';
      autoSpace.current = null;
      lastFix.current = null;
      if (applied) {
        context.insert(v);
      } else if (lastIsAutoSpace && SNAP_PUNCTUATION.includes(v)) {
        // "palavra ." → "palavra. " (depois da sugestão escolhida ou da correção automática)
        out.current.replaceTextBeforeCursor(1, `${v} `);
        context.replace(1, `${v} `);
      } else if (!(SNAP_PUNCTUATION.includes(v) && applyAutocorrect(v))) {
        out.current.insertText(v);
        context.insert(v);
      }
      if (shiftRef.current === 'once') setShift('off');
      // Nos números e símbolos o teclado continua neles; só o apóstrofo (e o
      // espaço, em typeSpace) voltam para as letras
      if (modeRef.current !== 'alpha' && v === "'") setMode('alpha');
      refresh.current();
    },
    // applyAutocorrect só lê refs e o contexto
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [context, setMode, setShift],
  );

  const typeSpace = useCallback(() => {
    rememberEmails(true);
    const now = Date.now();
    const before = context.lastChar();
    const auto = autoSpace.current;
    autoSpace.current = null;
    // Só vira ponto depois de uma palavra ("oi  " → "oi. "), nunca depois de "," ou "." ("oi,  " ficava "oi,. ")
    const afterWord = WORD_END.test(context.textBefore().slice(-2, -1));
    if (now - lastSpaceAt.current < DOUBLE_SPACE_MS && before === ' ' && afterWord && doubleSpaceOn()) {
      // Dois espaços seguidos: ponto final (como no iPhone)
      lastFix.current = null;
      out.current.replaceTextBeforeCursor(1, '. ');
      context.replace(1, '. ');
      lastSpaceAt.current = 0;
    } else if (auto === 'pick' && before === ' ') {
      // A sugestão escolhida já pôs o espaço: este não entra (nada de espaço duplo).
      // Um 2º espaço logo em seguida ainda vira ponto final
      lastSpaceAt.current = now;
    } else {
      lastFix.current = null;
      // Palavra errada + espaço: corrige sozinho (palavra + 1 espaço, numa edição só)
      if (applyAutocorrect(' ')) autoSpace.current = 'fix';
      else {
        out.current.insertText(' ');
        context.insert(' ');
      }
      lastSpaceAt.current = now;
    }
    if (modeRef.current !== 'alpha') setMode('alpha');
    refresh.current();
    // applyAutocorrect só lê refs e o contexto
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context, setMode]);

  const onShift = useCallback(() => {
    const now = Date.now();
    const s = shiftRef.current;
    if (s === 'lock') {
      setShift('off');
      lastShiftTap.current = 0;
    } else if (now - lastShiftTap.current < DOUBLE_TAP_MS) {
      // Dois toques rápidos: trava (vale também no início de frase, com a maiúscula automática)
      setShift('lock');
      lastShiftTap.current = 0;
    } else {
      setShift(s === 'off' ? 'once' : 'off');
      lastShiftTap.current = now;
    }
  }, [setShift]);

  /** Um ⌫ (desfaz a correção automática logo depois dela). */
  const deleteOnceRef = useRef<(applied?: boolean) => Promise<boolean>>(() => Promise.resolve(false));
  // applied: teclado novo, o ⌫ já apagou no campo (só quando não havia correção para desfazer)
  deleteOnceRef.current = (applied = false) => {
    autoSpace.current = null;
    if (applied) lastFix.current = null;
    else if (undoAutocorrect()) {
      refresh.current();
      return Promise.resolve(true);
    }
    context.deleteOne();
    refresh.current();
    return applied ? Promise.resolve(true) : out.current.deleteBackward();
  };
  const deleteOnce = useCallback(() => {
    deleteOnceRef.current();
  }, []);

  // Repetição do ⌫ (ver deleteRepeater: nunca deixa timer órfão e para sozinha
  // com o campo vazio). Antes, um timer perdido apagava o texto para sempre.
  const [deleteRepeater] = useState(() =>
    createDeleteRepeater(() => deleteOnceRef.current(), {
      delayMs: REPEAT_DELAY_MS,
      intervalMs: REPEAT_INTERVAL_MS,
      maxMs: MAX_REPEAT_MS,
    }),
  );
  const stopDelete = deleteRepeater.stop;

  // Para a repetição ao sair da tela de letras e quando o teclado é escondido
  // (nesse caso o "soltar o dedo" nunca chega ao ⌫).
  useEffect(() => stopDelete, [stopDelete]);
  useEffect(() => KeyboardBridge.onKeyboardHide(stopDelete), [stopDelete]);

  const run = useCallback(
    (key: KeyDef) => {
      const a = key.action;
      switch (a.t) {
        case 'char':
          // Letra: maiúscula ou não pelo shift DE AGORA. A tecla guarda a forma
          // do último desenho, e quem digita rápido toca antes de redesenhar
          // (saíam duas maiúsculas no começo da frase)
          typeText(key.letter ? (shiftRef.current !== 'off' ? key.letter.toUpperCase() : key.letter) : a.v);
          break;
        case 'space':
          typeSpace();
          break;
        case 'enter':
          rememberEmails(true);
          autoSpace.current = null;
          lastFix.current = null;
          out.current.sendEnter();
          // No formulário, o campo decide: texto longo (descrição) pula linha; os outros
          // passam ao próximo campo. O contexto relê o campo para saber o que aconteceu
          if (!internal) context.insert('\n');
          else context.resync();
          // Enter: se estava em símbolos, volta para letras
          if (modeRef.current === 'symbols') setMode('alpha');
          refresh.current();
          break;
        case 'mode':
          setMode(a.to);
          break;
        case 'emoji':
          setEmojiOpen(true);
          break;
        default:
          break;
      }
    },
    [context, internal, setMode, typeSpace, typeText],
  );

  // Versão web: o teclado do computador digita como as teclas do KEYCON (mesma
  // correção, sugestões, ⌫ e ↵). Num campo do próprio teclado (tradução,
  // formulários) as teclas vão para ele mesmo com o cursor na conversa; na
  // conversa, o campo da página aceita a digitação direta. Só com este teclado à
  // vista: os campos da tela do app (TextInput) continuam com o teclado do PC.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const doc = (globalThis as { document?: { addEventListener: Function; removeEventListener: Function } }).document;
    if (!doc) return;
    const onKey = (e: {
      key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; isComposing?: boolean;
      target: unknown; preventDefault(): void; stopPropagation(): void;
    }) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const area = areaRef.current as unknown as { offsetParent?: unknown } | null;
      if (!area || !area.offsetParent) return; // teclado escondido (ex.: tela do App)
      const el = e.target as { tagName?: string; isContentEditable?: boolean } | null;
      const inField = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || !!el.isContentEditable);
      if (!internal && inField) return; // conversa: o próprio campo da página recebe
      noteTyping();
      const key = e.key;
      if (key === 'Backspace') deleteOnceRef.current();
      else if (key === 'Enter') runRef.current({ id: 'enter', label: '', kind: 'enter', flex: 1, action: { t: 'enter' } } as KeyDef);
      else if (key === ' ') typeSpace();
      else if (key.length === 1) {
        // Letra sem Shift no PC: segue a maiúscula automática do teclado (início de frase, caps)
        const auto = /\p{L}/u.test(key) && key === key.toLowerCase() && shiftRef.current !== 'off';
        typeText(auto ? key.toUpperCase() : key);
      }
      else return;
      e.preventDefault();
      e.stopPropagation();
      handled = key;
    };
    // Botão com foco (ex.: o do Traduzir) "clica" ao soltar o espaço: segura esse clique
    let handled = '';
    const onKeyUp = (e: { key: string; preventDefault(): void; stopPropagation(): void }) => {
      if (handled && e.key === handled) {
        e.preventDefault();
        e.stopPropagation();
      }
      handled = '';
    };
    // Fase de captura: a tecla chega aqui antes do botão com foco
    doc.addEventListener('keydown', onKey, true);
    doc.addEventListener('keyup', onKeyUp, true);
    return () => {
      doc.removeEventListener('keydown', onKey, true);
      doc.removeEventListener('keyup', onKeyUp, true);
    };
  }, [internal, typeSpace, typeText]);

  /** Painel de emojis aberto no lugar das teclas. */
  const [emojiOpen, setEmojiOpen] = useState(false);
  const insertEmoji = useCallback(
    (emoji: string) => {
      autoSpace.current = null;
      lastFix.current = null;
      out.current.insertText(emoji);
      context.insert(emoji);
      refresh.current();
    },
    [context],
  );

  const pickSuggestion = useCallback(
    (item: SuggestionItem) => {
      const word = context.currentWord();
      const prev = context.previousWord();
      lastFix.current = null;
      if (item.email) {
        // Troca o começo digitado pelo e-mail inteiro (sem espaço: pode vir mais coisa)
        const typed = emailPrefix(context.currentToken());
        autoSpace.current = null;
        out.current.replaceTextBeforeCursor(typed.length, item.text);
        context.replace(typed.length, item.text);
        rememberEmailsIn(item.text, true);
        if (shiftRef.current === 'once') setShift('off');
        refresh.current();
        return;
      }
      if (item.signature) {
        // Assinatura: entra como está (não é palavra para aprender nem corrigir)
        autoSpace.current = null;
        out.current.insertText(item.text);
        context.insert(item.text);
        refresh.current();
        return;
      }
      // Já há um espaço logo depois do cursor (editando no meio do texto): não põe outro
      const space = context.nextChar() === ' ' ? '' : ' ';
      if (!word && !item.literal) {
        // Próxima palavra prevista
        learn(item.text, prev);
        out.current.insertText(`${item.text}${space}`);
        context.insert(`${item.text}${space}`);
      } else if (item.revert && (word || revertOffer.current)) {
        // A palavra de antes da correção: volta a ela e ela entra no dicionário.
        // Numa separação ("quero estar") troca as duas partes, não só a última
        const offer = revertOffer.current;
        revertOffer.current = null;
        const span = offer && offer.fixed !== word && revertTargetsFix(offer, word) ? offer.fixed.length : word.length;
        const before = span > word.length ? context.textBefore().slice(0, -span) : '';
        // A palavra antes da separação (como em TypingContext.previousWord)
        const prevOfFix =
          span <= word.length
            ? prev
            : !before.trim() || /[.!?…\n]\s*$/.test(before)
              ? '^'
              : /([A-Za-zÀ-ÖØ-öø-ÿ]+)[\s,]+$/.exec(before)?.[1]?.toLowerCase();
        keepAsTyped.current.add(item.text.toLowerCase());
        accept(item.text, prevOfFix);
        out.current.replaceTextBeforeCursor(span, `${item.text}${space}`);
        context.replace(span, `${item.text}${space}`);
      } else if (item.literal || !word) {
        // Manter o que foi digitado (e não corrigir mais essa palavra). Tocar na
        // palavra "entre aspas" é o único jeito de uma palavra nova entrar no dicionário
        const tail = word ? context.wordTail() : '';
        if (word) {
          keepAsTyped.current.add((word + tail).toLowerCase());
          if (item.correct) learn(word + tail, prev);
          else accept(word + tail, prev);
        }
        if (tail && out.current.moveCursor) {
          // Cursor no meio da palavra: só vai para o fim dela (não parte a palavra com um espaço)
          out.current.moveCursor(Array.from(tail).length).catch(() => {});
        } else if (space) {
          out.current.insertText(' ');
          context.insert(' ');
        }
      } else {
        learn(item.text, prev);
        const tail = context.wordTail();
        if (tail && out.current.moveCursor) {
          // Cursor no meio da palavra: vai para o fim dela e troca a palavra toda
          // (sem espaço novo: depois dela já vem o resto do texto)
          const sink = out.current;
          sink
            .moveCursor!(Array.from(tail).length)
            .then(() => sink.replaceTextBeforeCursor(word.length + tail.length, item.text))
            .catch(() => {});
          context.dropTail(tail.length);
          context.replace(word.length, item.text);
        } else {
          out.current.replaceTextBeforeCursor(word.length, `${item.text}${space}`);
          context.replace(word.length, `${item.text}${space}`);
        }
      }
      autoSpace.current = space ? 'pick' : null;
      lastSpaceAt.current = 0;
      if (shiftRef.current === 'once') setShift('off');
      refresh.current();
    },
    [context, setShift],
  );

  // ── Toques ───────────────────────────────────────────────────────────

  const areaRef = useRef<View>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const rowBoxes = useRef<Box[]>([]);
  const areaWidth = useRef(0);
  /** Layout ÷ tela: 1 no celular; menor que 1 quando a página reduz o teclado (zoom do simulador web). */
  const scale = useRef(1);
  const touches = useRef(new Map<string, ActiveTouch>());

  const measuredAt = useRef(0);
  const measureOrigin = useCallback((e?: LayoutChangeEvent) => {
    measuredAt.current = Date.now();
    if (e) areaWidth.current = e.nativeEvent.layout.width;
    if (Platform.OS === 'web') {
      // Na web a página pode reduzir o teclado (zoom do simulador): mede na tela,
      // onde chegam os toques, e converte para o layout pela escala
      areaRef.current?.measureInWindow((x, y, w) => {
        // measureInWindow é relativo à janela; os toques (pageX/pageY), à página
        const win = (globalThis as { scrollX?: number; scrollY?: number });
        const sx = win.scrollX ?? 0;
        const sy = win.scrollY ?? 0;
        origin.current = { x: x + sx, y: y + sy };
        if (w > 0 && areaWidth.current > 0) scale.current = areaWidth.current / w;
      });
      return;
    }
    areaRef.current?.measure((_x, _y, _w, _h, pageX, pageY) => {
      if (typeof pageX === 'number' && typeof pageY === 'number') origin.current = { x: pageX, y: pageY };
    });
  }, []);

  // O teclado pode mudar de lugar sem mudar de tamanho (ex.: abriu junto com a
  // tela grande): mede de novo logo depois de aparecer e ao fim de cada toque
  useEffect(() => {
    const timers = [150, 400, 900].map(ms => setTimeout(() => measureOrigin(), ms));
    return () => timers.forEach(clearTimeout);
  }, [measureOrigin]);

  /** Retângulo de cada tecla, calculado pelas linhas (as teclas dividem a linha pelo flex). */
  const keyRects = useCallback((): KeyRect<KeyDef>[] => {
    const out: KeyRect<KeyDef>[] = [];
    rowsRef.current.forEach((row, i) => {
      const box = rowBoxes.current[i];
      if (!box) return;
      // Mesma conta do flex da fileira, com os respiros das pontas
      const inset = rowInset(row);
      const totalFlex = row.reduce((sum, k) => sum + k.flex, 0) + inset * 2;
      const gaps = row.length - 1 + (inset ? 2 : 0);
      const unit = (box.w - KEY_GAP * gaps) / totalFlex;
      let x = box.x + (inset ? inset * unit + KEY_GAP : 0);
      for (const key of row) {
        const w = unit * key.flex;
        out.push({ x, y: box.y, w, h: box.h, key });
        x += w + KEY_GAP;
      }
    });
    return out;
  }, []);

  const pointOf = (t: NativeTouchEvent) =>
    origin.current
      ? { x: (t.pageX - origin.current.x) * scale.current, y: (t.pageY - origin.current.y) * scale.current }
      : { x: t.locationX, y: t.locationY };

  /** Digita a opção de acento sob o dedo e fecha as opções. */
  const commitAccent = useCallback(
    (active: ActiveTouch) => {
      const session = active.accent;
      if (!session) return;
      active.accent = undefined;
      accentPopup.current?.hide();
      typeText(session.options[session.index]);
    },
    [typeText],
  );

  /** Confirma a tecla de um toque que ainda não agiu (soltou o dedo ou outro dedo encostou). */
  const finish = useCallback(
    (active: ActiveTouch) => {
      if (active.timer) clearTimeout(active.timer);
      active.timer = null;
      if (active.accent) {
        commitAccent(active);
        return;
      }
      if (active.done) return;
      active.done = true;
      run(active.key);
    },
    [commitAccent, run],
  );

  const onTouchDown = useCallback(
    (t: NativeTouchEvent) => {
      // O trabalho de fundo (nuvem, dicionário) espera a pessoa parar de digitar
      noteTyping();
      // Digitação rápida: o dedo anterior ainda está na tela → confirma já
      touches.current.forEach(finish);

      const { x, y } = pointOf(t);
      const rects = keyRects();
      const prefix = modeRef.current === 'alpha' ? context.currentWord() : '';
      const hit = resolveLetter(rects, x, y, prefix, k => k.letter ?? null);
      if (!hit) return;
      const key = hit.key;
      const active: ActiveTouch = { key, done: false, timer: null };
      const id = String(t.identifier);
      touches.current.set(id, active);
      feedback.current?.press(id, hit, key);
      const a = key.action.t;
      keyTapFeedback((a === 'delete' ? 'delete' : a === 'space' ? 'space' : a === 'enter' ? 'enter' : 'key') as TapSound);

      if (key.action.t === 'shift') {
        active.done = true;
        onShift();
      } else if (key.action.t === 'delete') {
        active.done = true;
        deleteRepeater.start();
      } else if (key.action.t === 'space') {
        // Arrastar o espaço para os lados anda com o cursor (onTouchMove)
        if (out.current.moveCursor) active.cursor = { startX: x, startY: y, moved: 0, lines: 0, active: false, lastX: x, lastY: y, lastAt: 0, restX: 0, restY: 0 };
      } else if (key.letter && ACCENTS[key.letter] && modeRef.current === 'alpha') {
        const letter = key.letter;
        active.timer = setTimeout(() => {
          active.timer = null;
          if (active.done) return;
          // Segurou: abre os acentos acima da tecla. A própria letra fica sob o
          // dedo; arrastar escolhe, soltar digita a escolhida e fecha.
          active.done = true;
          feedback.current?.release(id);
          const upper = shiftRef.current !== 'off';
          const options = [letter, ...ACCENTS[letter]].map(c => (upper ? c.toUpperCase() : c));
          const optW = Math.max(hit.w, 30);
          const total = optW * options.length;
          let x0 = hit.x;
          if (areaWidth.current && x0 + total > areaWidth.current - 2) x0 = Math.max(2, areaWidth.current - 2 - total);
          active.accent = { options, index: 0, x0, optW };
          accentPopup.current?.show({ x: x0, y: hit.y - hit.h - 10, w: optW, h: hit.h + 4, options, index: 0 });
        }, LONG_PRESS_MS);
      }
    },
    // pointOf só lê refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [context, deleteRepeater, finish, keyRects, onShift, setShift],
  );

  /**
   * Movimentos do cursor ainda não enviados. O dedo gera dezenas de movimentos por
   * segundo; cada pedido ao sistema relê o campo (no Android, o texto inteiro). Um
   * pedido por vez: o que chega enquanto ele não volta é somado e vai junto no
   * próximo — o cursor acompanha o dedo sem fila atrasada.
   */
  const cursorQueue = useRef({ chars: 0, lines: 0, busySince: 0 });
  const lastTickAt = useRef(0);
  const flushCursor = useCallback(() => {
    const q = cursorQueue.current;
    const now = Date.now();
    if (q.busySince && now - q.busySince < CURSOR_STUCK_MS) return;
    const { chars, lines } = q;
    if (!chars && !lines) {
      q.busySince = 0;
      return;
    }
    q.chars = 0;
    q.lines = 0;
    q.busySince = now;
    const sink = out.current;
    const jobs: Promise<unknown>[] = [];
    if (chars && sink.moveCursor) jobs.push(sink.moveCursor(chars).catch(() => false));
    if (lines && sink.moveCursorLines) jobs.push(sink.moveCursorLines(lines).catch(() => false));
    Promise.all(jobs).then(() => {
      q.busySince = 0;
      flushCursor();
    });
  }, []);
  /**
   * Um passo do cursor. Sem vibração a cada caractere (dava a sensação de degraus,
   * de o cursor "grudar" nas letras): só um tique leve ao trocar de linha.
   */
  const cursorStep = useCallback((chars: number, lines: number) => {
    const q = cursorQueue.current;
    q.chars += chars;
    q.lines += lines;
    const now = Date.now();
    if (lines && now - lastTickAt.current >= CURSOR_TICK_MS) {
      lastTickAt.current = now;
      KeyboardBridge.hapticTick();
    }
    flushCursor();
  }, [flushCursor]);

  /** Dedo arrastando: no espaço, anda com o cursor; com os acentos abertos, escolhe a opção sob ele. */
  const onTouchMove = useCallback((t: NativeTouchEvent) => {
    const id = String(t.identifier);
    const active = touches.current.get(id);
    const cursor = active?.cursor;
    if (active && cursor) {
      const p = pointOf(t);
      const dx = p.x - cursor.startX;
      const dy = p.y - cursor.startY;
      if (!cursor.active) {
        const sideways = Math.abs(dx) >= CURSOR_START;
        const vertical = Math.abs(dy) >= CURSOR_START_V && !!out.current.moveCursorLines;
        if (!sideways && !vertical) return;
        // Virou "modo cursor": soltar não digita o espaço, e as teclas ficam vazias
        cursor.active = true;
        active.done = true;
        // Anda a partir daqui (o trecho até virar modo cursor não conta)
        cursor.lastX = p.x;
        cursor.lastY = p.y;
        cursor.lastAt = Date.now();
        // Vibração firme (vale mesmo com a vibração das teclas desligada): o modo cursor ligou
        KeyboardBridge.hapticCursorMode();
        lastTickAt.current = Date.now();
        feedback.current?.release(id);
        setTrackpad(true);
      }
      autoSpace.current = null;
      lastFix.current = null;
      // Como um mouse: o quanto o dedo andou desde o último movimento, acelerado pela velocidade
      const now = Date.now();
      const mx = p.x - cursor.lastX;
      const my = p.y - cursor.lastY;
      const speed = Math.hypot(mx, my) / Math.max(8, now - cursor.lastAt);
      const gain = 1 + (CURSOR_MAX_GAIN - 1) * Math.min(1, Math.max(0, (speed - CURSOR_SLOW) / (CURSOR_FAST - CURSOR_SLOW)));
      cursor.lastX = p.x;
      cursor.lastY = p.y;
      cursor.lastAt = now;
      cursor.restX += (mx * gain) / CURSOR_STEP;
      const delta = Math.trunc(cursor.restX);
      cursor.restX -= delta;
      // Para cima e para baixo: linha a linha, mantendo a coluna
      let deltaLines = 0;
      if (out.current.moveCursorLines) {
        cursor.restY += (my * gain) / CURSOR_LINE_STEP;
        deltaLines = Math.trunc(cursor.restY);
        cursor.restY -= deltaLines;
      }
      if (delta !== 0 || deltaLines !== 0) cursorStep(delta, deltaLines);
      return;
    }
    const session = active?.accent;
    if (!session) return;
    const { x } = pointOf(t);
    const index = Math.max(0, Math.min(session.options.length - 1, Math.floor((x - session.x0) / session.optW)));
    if (index !== session.index) {
      session.index = index;
      accentPopup.current?.select(index);
    }
    // pointOf só lê refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cursorStep]);

  const onTouchUp = useCallback(
    (id: string) => {
      const active = touches.current.get(id);
      feedback.current?.release(id);
      if (!active) return;
      touches.current.delete(id);
      // Soltou o dedo no modo cursor: as teclas voltam
      if (active.cursor?.active) setTrackpad(false);
      if (active.key.action.t === 'delete') stopDelete();
      finish(active);
      // Só de vez em quando: medir a cada letra era uma ida e volta ao sistema por tecla
      if (touches.current.size === 0 && Date.now() - measuredAt.current > REMEASURE_MS) measureOrigin();
    },
    [finish, measureOrigin, stopDelete],
  );

  const cancelAll = useCallback(() => {
    touches.current.forEach(a => a.timer && clearTimeout(a.timer));
    touches.current.clear();
    feedback.current?.clear();
    accentPopup.current?.hide();
    stopDelete();
    setTrackpad(false);
  }, [stopDelete]);

  const responder = useMemo(
    () => ({
      onStartShouldSetResponder: () => true,
      onResponderTerminationRequest: () => false,
      // Disparam para CADA dedo (o primeiro e os seguintes)
      onResponderStart: (e: GestureResponderEvent) => {
        for (const t of pointsOf(e)) onTouchDown(t);
      },
      onResponderMove: (e: GestureResponderEvent) => {
        for (const t of pointsOf(e)) onTouchMove(t);
      },
      onResponderEnd: (e: GestureResponderEvent) => {
        for (const t of pointsOf(e)) onTouchUp(String(t.identifier));
        // iPhone: de vez em quando mede quanto a letra demorou do dedo ao campo
        if (!internal) sampleKey(e.nativeEvent.timestamp);
      },
      onResponderTerminate: cancelAll,
    }),
    [cancelAll, internal, onTouchDown, onTouchMove, onTouchUp],
  );

  const onRowLayout = (i: number) => (e: LayoutChangeEvent) => {
    const { x, y, width, height } = e.nativeEvent.layout;
    rowBoxes.current[i] = { x, y, w: width, h: height };
  };

  // ── Teclado novo do iPhone (teste): conversa com as teclas nativas ─────
  // Cada tecla vem numerada (onNativeKey). Letras comuns, o ⌫ simples e o espaço pronto já
  // entraram no campo (applied): aqui só a cópia local e o resto (corretor, barra, maiúscula).
  // O resto o JS faz como no clássico. Depois, o estado volta para as teclas (sendHint).

  /** Última tecla nativa já tratada (o estado mandado vale a partir dela). */
  const nativeSeq = useRef(0);
  /** Relendo o campo (teclado abriu, cursor andou): as teclas nativas esperam pelo JS. */
  const hintHold = useRef(0);
  /** Os últimos espaços prontos mandados (o que entrar diz qual foi). */
  const spacePlans = useRef<Array<{ id: number; plan: AutocorrectPlan }>>([]);

  /** Diz às teclas nativas o estado do JS depois da última tecla tratada. */
  const sendHint = (space: NativeKeysState['space'] = null) => {
    if (!nativeRef.current || hintHold.current > 0) return;
    KeyboardBridge.setNativeKeysState({
      seq: nativeSeq.current,
      shift: shiftRef.current,
      mode: modeRef.current,
      word: context.currentWord(),
      deleteFast: !lastFix.current,
      space,
    });
  };

  /**
   * O que o espaço faria agora (a mesma conta do typeSpace), para as teclas nativas fazerem
   * sozinhas. null = o JS decide: logo depois de outro espaço (dois espaços viram ponto, o
   * espaço da sugestão engole o seguinte).
   */
  const planSpace = (): NativeKeysState['space'] => {
    if (context.lastChar() === ' ') return null;
    const plan = planAutocorrect();
    const count = plan.edit ? plan.edit.count : 0;
    const text = plan.edit ? `${plan.edit.fixed} ` : ' ';
    const id = ++spacePlanIds;
    spacePlans.current = [...spacePlans.current.slice(-3), { id, plan }];
    const shiftAfter: ShiftState =
      shiftRef.current === 'lock' ? 'lock' : autoCapsOn() && context.atSentenceStartAfter(count, text) ? 'once' : 'off';
    return { id, count, text, shiftAfter };
  };

  /** Estado + espaço pronto (depois que a barra calculou a palavra atual). */
  const sendPlan = () => {
    if (nativeRef.current && hintHold.current === 0) sendHint(planSpace());
  };

  /** Segura o estado até o campo ser relido (enquanto isso as teclas nativas mandam tudo para o JS). */
  const holdHints = (reading: Promise<void>) => {
    hintHold.current++;
    reading.finally(() => {
      hintHold.current--;
      sendPlan();
    });
  };

  /** O espaço pronto entrou pelas teclas nativas: a cópia local e o resto do typeSpace. */
  const commitNativeSpace = (id: number | undefined) => {
    const ready = spacePlans.current.find(p => p.id === id);
    spacePlans.current = [];
    rememberEmails(true);
    autoSpace.current = null;
    lastFix.current = null;
    if (ready) {
      if (commitAutocorrect(ready.plan, ' ', true)) autoSpace.current = 'fix';
      else context.insert(' ');
    } else {
      // Não devia acontecer (o espaço não é um que o JS mandou): relê o campo
      holdHints(context.resync());
    }
    lastSpaceAt.current = Date.now();
    if (modeRef.current !== 'alpha') setMode('alpha');
    refresh.current();
  };

  /** Uma tecla das teclas nativas. Depois, o estado volta para elas. */
  const onNativeKey = useRef<(e: NativeKeyEvent) => void>(() => {});
  onNativeKey.current = e => {
    nativeSeq.current = e.seq;
    // O trabalho de fundo (nuvem, dicionário) espera a pessoa parar de digitar
    noteTyping();
    switch (e.t) {
      case 'char':
        typeText(e.v, e.applied);
        if (e.ms !== undefined) recordKeyMs(e.ms);
        else if (!e.applied) sampleKey(e.ts);
        break;
      case 'delete':
        deleteOnceRef.current(e.applied);
        break;
      case 'space':
        if (e.applied) commitNativeSpace(e.id);
        else typeSpace();
        if (e.ms !== undefined) recordKeyMs(e.ms);
        else if (!e.applied) sampleKey(e.ts);
        break;
      case 'enter':
        runRef.current(ENTER_KEY);
        break;
      case 'shift':
        setShift(e.state);
        sendPlan();
        return;
      case 'mode':
        setMode(e.to);
        sendPlan();
        return;
      case 'emoji':
        setEmojiOpen(true);
        break;
      case 'cursor':
        autoSpace.current = null;
        lastFix.current = null;
        // O cursor andou: relê o campo antes de as teclas voltarem a digitar sozinhas
        if (e.phase === 'end') {
          holdHints(context.resync());
          return;
        }
        break;
      case 'sync':
        // Toque fora das teclas (barra, menu) já tratado, ou vista nova das teclas
        sendPlan();
        return;
      default:
        break;
    }
    sendHint();
  };
  useEffect(() => {
    if (!canNative) return;
    return KeyboardBridge.onNativeKey(e => onNativeKey.current(e));
  }, [canNative]);

  /** Vibração e som (as teclas nativas tocam sozinhas): relidos quando o teclado abre. */
  const [tapConfig, setTapConfig] = useState(tapFeedbackConfig);
  useEffect(() => {
    if (!canNative) return;
    return KeyboardBridge.onKeyboardShow(() => {
      // A chave do teste pode ter mudado no app com o teclado fechado
      setNativeMode(nativeKeysOn());
      setTapConfig(prev => {
        const next = tapFeedbackConfig();
        return next.level === prev.level && next.sound === prev.sound ? prev : next;
      });
    });
  }, [canNative]);

  // Configurações › Desempenho do teclado: de qual teclado é a medida
  useEffect(() => {
    if (!internal) setKeyEngine(nativeKeys ? 'native' : 'classic');
  }, [internal, nativeKeys]);

  // A "tecla invisível" nativa usa o mesmo dicionário: vai uma vez por idioma, com o teclado parado
  useEffect(() => {
    if (!nativeKeys) return;
    const send = () => {
      if (nativeLexiconLang === typingLang) return;
      const snap = lexiconSnapshot(typingLang);
      if (!snap) {
        runWhenIdle('nativeLexicon', send, 1500);
        return;
      }
      nativeLexiconLang = snap.lang;
      KeyboardBridge.setNativeLexicon(snap.lang, snap.text);
    };
    runWhenIdle('nativeLexicon', send, 800);
    return () => cancelIdle('nativeLexicon');
  }, [nativeKeys, typingLang]);

  /** O desenho das teclas nativas: fileiras e letra do iPhone, com as cores e os ícones do KEYCON. */
  const colors = useColors();
  const nativeConfig = useMemo((): NativeKeysConfig | null => {
    if (!nativeKeys) return null;
    const { faces, pressed, popup } = iphoneKeyColors(colors.scheme === 'dark');
    const layer = (m: Mode) =>
      buildIphoneRows(m, typingLang).map(row =>
        row.map(k => ({ id: k.id, label: k.label, icon: k.icon, kind: k.kind, flex: k.flex, action: k.action, letter: k.letter })),
      );
    return {
      lang: typingLang,
      layers: { alpha: layer('alpha'), numeric: layer('numeric'), symbols: layer('symbols') },
      accents: ACCENTS,
      icons: Object.fromEntries(NATIVE_ICONS.map(n => [n, iconShapes(n)])),
      style: {
        faces,
        pressed,
        text: colors.scheme === 'dark' ? '#FFFFFF' : '#000000',
        textSecondary: colors.textSecondary,
        onPrimary: colors.onPrimary,
        primary: colors.primary,
        // O balão é da cor da tecla (no escuro, um pouco mais claro, como no iPhone)
        popup,
        enterText: enterIconColor(colors.scheme === 'dark'),
        keyRadius: radius.key + 1.5,
        popupRadius: radius.sm,
        optionRadius: radius.key,
        rowGap: compact ? 5 : 11,
        keyGap: 6.3,
        padH: 6.7,
        padTop: compact ? 1 : 2,
        padBottom: compact ? 2 : 4,
        fontScale,
        blankOpacity: 0.55,
      },
      feedback: tapConfig,
      timing: {
        longPressMs: LONG_PRESS_MS,
        doubleTapMs: DOUBLE_TAP_MS,
        repeatDelayMs: REPEAT_DELAY_MS,
        repeatIntervalMs: REPEAT_INTERVAL_MS,
        repeatMaxMs: MAX_REPEAT_MS,
      },
      cursor: {
        start: CURSOR_START,
        step: CURSOR_STEP,
        startV: CURSOR_START_V,
        lineStep: CURSOR_LINE_STEP,
        slow: CURSOR_SLOW,
        fast: CURSOR_FAST,
        // Ponteiro livre: 1 para 1 com o dedo, como no teclado da Apple (só acelera no gesto rápido)
        maxGain: 1.4,
        tickMs: CURSOR_TICK_MS,
      },
      snap: SNAP_PUNCTUATION,
      sampleEvery: 8,
    };
  }, [nativeKeys, colors, typingLang, compact, fontScale, tapConfig]);

  if (emojiOpen) {
    return (
      <View style={styles.container} testID="typing-keyboard">
        <EmojiPanel
          onPick={insertEmoji}
          onDelete={deleteOnce}
          onDeleteHoldStart={deleteRepeater.start}
          onDeleteHoldEnd={stopDelete}
          onClose={() => setEmojiOpen(false)}
        />
      </View>
    );
  }

  return (
    <View style={styles.container} testID="typing-keyboard">
      <SuggestionBar
        ref={suggestionBar}
        onPick={pickSuggestion}
        autofill={!internal}
        clip={internal ? null : clip}
        onPasteClip={pasteClip}
        onDismissClip={dismissClip}
      />

      {nativeConfig ? (
        // Teclado novo (teste): as teclas do próprio iPhone (NativeKeys)
        <NativeKeys style={styles.keysArea} config={nativeConfig} />
      ) : (
        <View ref={areaRef} style={styles.keysArea} onLayout={measureOrigin} {...responder}>
          {/* As teclas só desenham: quem recebe o toque é a área inteira */}
          <View style={[styles.rows, compact && styles.rowsCompact]} pointerEvents="none">
            {rows.map((row, i) => (
              <View key={i} style={styles.row} onLayout={onRowLayout(i)}>
                {rowInset(row) > 0 && <View style={{ flex: rowInset(row) }} />}
                {row.map(k => (
                  <KeyView
                    key={k.id}
                    label={k.label}
                    icon={k.icon}
                    kind={k.kind}
                    flex={k.flex}
                    active={k.action.t === 'shift' && shift !== 'off'}
                    scale={fontScale}
                    blank={trackpad}
                  />
                ))}
                {rowInset(row) > 0 && <View style={{ flex: rowInset(row) }} />}
              </View>
            ))}
          </View>
          <PressFeedback ref={feedback} scale={fontScale} />
          <AccentPopup ref={accentPopup} />
        </View>
      )}
    </View>
  );
}

// ── Teclas (só desenho) ─────────────────────────────────────────────────

interface KeyViewProps {
  label: string;
  icon?: IconName;
  kind: KeyKind;
  flex: number;
  active: boolean;
  /** Tamanho das teclas (Configurações do teclado): 1 = normal. */
  scale: number;
  /** Modo cursor (espaço arrastado): só o desenho da tecla, sem letra nem ícone. */
  blank?: boolean;
}

/** Tamanho da letra multiplicado pelo tamanho das teclas escolhido. */
const sized = (base: number, scale: number) => (scale === 1 ? null : { fontSize: Math.round(base * scale) });

/** Nome do idioma na barra de espaço (com o 🌐 na frente). */
const SPACE_LABEL: Record<string, string> = { pt: 'Português (BR)', en: 'English (US)', es: 'Español' };

const KeyView = memo(({ label, icon, kind, flex, active, scale, blank }: KeyViewProps) => {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View
      // O espaço mostra o idioma; o nome da tecla continua "espaço"
      testID={kind === 'space' ? 'key-espaço' : `key-${label}`}
      accessibilityLabel={kind === 'space' ? `${t('espaço')}, ${label}` : label}
      style={[styles.key, styles.keyClear, { flex }, blank && styles.keyBlank]}>
      <KeyFace kind={kind === 'enter' ? 'enter' : kind === 'func' ? 'func' : 'char'} active={active} radius={radius.key + 2} />
      {blank ? null : kind === 'space' ? (
        <View style={styles.spaceRow}>
          <Icon name="globo" size={Math.round(17 * scale)} color={colors.textSecondary} strokeWidth={1.6} />
          <Text style={[styles.label, styles.labelSpace, sized(14, scale)]} numberOfLines={1}>
            {label}
          </Text>
        </View>
      ) : icon ? (
        // Dentro de uma View: na web o fundo (svg absoluto) passaria por cima do ícone
        <View>
          <Icon name={icon} size={Math.round(22 * scale)} color={kind === 'enter' ? enterIconColor(colors.scheme === 'dark') : colors.text} />
        </View>
      ) : (
        <Text
          style={[
            styles.label,
            sized(20, scale),
            kind === 'func' && [styles.labelFunc, sized(14, scale)],
          ]}>
          {label}
        </Text>
      )}
    </View>
  );
});

// ── Acentos: opções acima da tecla segurada ───────────────────────────

interface AccentPopupHandle {
  show(state: AccentPopupState): void;
  select(index: number): void;
  hide(): void;
}

interface AccentPopupState {
  x: number;
  y: number;
  /** Largura e altura de cada opção. */
  w: number;
  h: number;
  options: string[];
  index: number;
}

/** Fileira de acentos; a opção sob o dedo fica em coral. Só desenho (o toque é da área). */
const AccentPopup = memo(
  forwardRef<AccentPopupHandle>((_props, ref) => {
    const styles = useStyles();
    const [state, setState] = useState<AccentPopupState | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        show: setState,
        select: index => setState(s => (s && s.index !== index ? { ...s, index } : s)),
        hide: () => setState(null),
      }),
      [],
    );

    if (!state) return null;
    return (
      <View
        pointerEvents="none"
        testID="accent-popup"
        style={[styles.accentPopup, { left: state.x - 4, top: state.y - 4, height: state.h + 8 }]}>
        {state.options.map((option, i) => (
          <View
            key={option}
            testID={`accent-${option}`}
            style={[styles.accentOption, { width: state.w, height: state.h }, i === state.index && styles.accentOptionActive]}>
            <Text style={[styles.accentLabel, i === state.index && styles.accentLabelActive]}>{option}</Text>
          </View>
        ))}
      </View>
    );
  }),
);

// ── Destaque da tecla apertada (balão com a letra, como no celular) ─────

interface PressFeedbackHandle {
  press(id: string, box: Box, key: KeyDef): void;
  release(id: string): void;
  clear(): void;
}

interface Pressed {
  id: string;
  box: Box;
  key: KeyDef;
}

const PressFeedback = memo(
  forwardRef<PressFeedbackHandle, { scale: number }>(({ scale }, ref) => {
    const colors = useColors();
    const styles = useStyles();
    const [pressed, setPressed] = useState<Pressed[]>([]);

    useImperativeHandle(
      ref,
      () => ({
        press: (id, box, key) => setPressed(list => [...list.filter(p => p.id !== id), { id, box, key }]),
        release: id => setPressed(list => (list.some(p => p.id === id) ? list.filter(p => p.id !== id) : list)),
        clear: () => setPressed([]),
      }),
      [],
    );

    return (
      <View style={styles.feedbackLayer} pointerEvents="none">
        {pressed.map(({ id, box, key }) => {
          const bubble = key.kind === 'char';
          return (
            <React.Fragment key={id}>
              <View
                style={[
                  styles.key,
                  styles.feedbackKey,
                  // Cor lisa: um degradê (SVG) criado e apagado a cada toque pesava no iPhone
                  { backgroundColor: pressedColor(key.kind, colors.scheme === 'dark') },
                  { left: box.x, top: box.y, width: box.w, height: box.h },
                ]}>
                {key.icon ? (
                  <View>
                    <Icon name={key.icon} size={Math.round(22 * scale)} color={key.kind === 'enter' ? enterIconColor(colors.scheme === 'dark') : colors.text} />
                  </View>
                ) : (
                  <Text style={[styles.label, sized(20, scale), key.kind === 'space' && [styles.labelSpace, sized(13, scale)]]}>{key.label}</Text>
                )}
              </View>
              {bubble && (
                <View
                  style={[
                    styles.bubble,
                    { left: box.x - 6, top: box.y - box.h - 6, width: box.w + 12, height: box.h + 4 },
                  ]}>
                  <Text style={[styles.bubbleLabel, sized(26, scale)]}>{key.label}</Text>
                </View>
              )}
            </React.Fragment>
          );
        })}
      </View>
    );
  }),
);

const useStyles = makeStyles(colors => ({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  keysArea: {
    flex: 1,
  },
  rows: {
    flex: 1,
    paddingHorizontal: 3,
    paddingTop: 2,
    paddingBottom: 4,
    gap: ROW_GAP,
  },
  rowsCompact: {
    gap: 5,
    paddingTop: 1,
    paddingBottom: 2,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: KEY_GAP,
  },
  accentPopup: {
    position: 'absolute',
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.key,
    zIndex: 10,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 8,
  },
  accentOption: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.key,
  },
  accentOptionActive: {
    backgroundColor: colors.primary,
  },
  accentLabel: {
    color: colors.text,
    fontSize: 22,
  },
  accentLabelActive: {
    ...onCoralText,
    color: colors.onPrimary,
    fontWeight: '600',
  },
  key: {
    borderRadius: radius.key + 2,
    backgroundColor: colors.key,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /** O fundo é desenhado pelo KeyFace (degradê com borda fina). */
  keyClear: { backgroundColor: 'transparent' },
  // Modo cursor: a tecla some quase toda, fica só o contorno do teclado
  keyBlank: { opacity: 0.55 },
  keyFunc: {
    backgroundColor: colors.keySpecial,
  },
  keyEnter: {
    backgroundColor: colors.primary,
  },
  keyEnterPressed: {
    backgroundColor: colors.primaryStrong,
  },
  keyPressed: {
    backgroundColor: colors.keyActive,
  },
  label: {
    color: colors.text,
    fontSize: 20,
  },
  labelFunc: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.text,
  },
  labelSpace: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  spaceRow: { flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: '100%', paddingHorizontal: 6 },
  feedbackLayer: {
    position: 'absolute',
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
  },
  feedbackKey: {
    position: 'absolute',
  },
  bubble: {
    position: 'absolute',
    borderRadius: radius.sm,
    backgroundColor: colors.key,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  bubbleLabel: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '500',
  },
}));
