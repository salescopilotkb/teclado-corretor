/**
 * Configurações do teclado (Conta › Configurações do teclado no app).
 *
 * Ficam no armazenamento que o app e o teclado dividem e são da CONTA: saem ao
 * trocar de conta (Repo.clearUserData) e vão na cópia na nuvem
 * (src/sync/cloudBackup.ts, item "keyboard" dos ajustes). Os padrões são o
 * jeito que o teclado sempre funcionou: quem não mexe não vê diferença.
 */
import { DEFAULT_MENU_ORDER, KEYBOARD_ACCOUNT_KEYS, Repo, storage } from '../storage/storage';
import { getTypingLanguage, LANGUAGES, setEnabledTypingLanguages, setTypingLanguage } from '../i18n';
import type { Lang } from '../i18n';
import { KeyboardBridge } from '../native/KeyboardBridge';
import type { MenuTab } from '../types';

const K = {
  autocorrect: 'keyboard.autocorrect',
  suggestions: 'keyboard.suggestions',
  autoCaps: 'keyboard.autoCaps',
  doubleSpace: 'keyboard.doubleSpace',
  vibration: 'keyboard.vibration',
  sound: 'keyboard.sound',
  keySize: 'keyboard.keySize',
  /** Espaço embaixo do teclado (Android 15+): automático, menos ou mais. */
  bottomSpace: 'keyboard.bottomSpace',
  languages: 'keyboard.languages',
  /** Idioma em que o teclado digita, escolhido pela pessoa (botão de idioma do teclado). */
  typingLang: 'keyboard.typingLang',
  clipPreview: 'keyboard.clipPreview',
  signature: 'keyboard.signature',
  skinTone: 'keyboard.skinTone',
  /** E-mails digitados (typing/emailMemory): da conta, como os ajustes. */
  emails: 'keyboard.emails',
} as const;

const flag = (key: string) => storage.getBoolean(key) !== false;
const pick = <T extends string>(key: string, allowed: readonly T[], fallback: T): T => {
  const v = storage.getString(key) as T | undefined;
  return v && allowed.includes(v) ? v : fallback;
};

// ── Liga/desliga (todos ligados por padrão) ──────────────────────────────

/** Correção automática: troca a palavra errada ao apertar espaço. */
export const AUTOCORRECT_KEY = K.autocorrect;
export const autocorrectOn = () => flag(K.autocorrect);
export const setAutocorrect = (on: boolean) => storage.set(K.autocorrect, on);

/** Sugestões de palavras (a barra em cima das letras). */
export const SUGGESTIONS_KEY = K.suggestions;
export const suggestionsOn = () => flag(K.suggestions);
export const setSuggestions = (on: boolean) => storage.set(K.suggestions, on);

/** Maiúscula automática no começo da mensagem e depois de . ! ? */
export const autoCapsOn = () => flag(K.autoCaps);
export const setAutoCaps = (on: boolean) => storage.set(K.autoCaps, on);

/** Dois toques no espaço viram ". " */
export const doubleSpaceOn = () => flag(K.doubleSpace);
export const setDoubleSpace = (on: boolean) => storage.set(K.doubleSpace, on);

/** Prévia do que foi copiado na barra de sugestões (Android). */
export const clipPreviewOn = () => flag(K.clipPreview);
export const setClipPreview = (on: boolean) => storage.set(K.clipPreview, on);

// ── Vibração e som ao tocar (desligados por padrão, como sempre foi) ──────

export const VIBRATIONS = ['off', 'light', 'medium', 'strong'] as const;
export type Vibration = (typeof VIBRATIONS)[number];
export const vibration = (): Vibration => pick(K.vibration, VIBRATIONS, 'off');
export const setVibration = (v: Vibration) => storage.set(K.vibration, v);

export const soundOn = () => storage.getBoolean(K.sound) === true;
export const setSound = (on: boolean) => storage.set(K.sound, on);

/** Que tecla foi tocada (cada uma tem o seu som no celular). */
export type TapSound = 'key' | 'delete' | 'space' | 'enter';

/** Vibração (0 a 3) e som das teclas, para as teclas nativas do iPhone (teclado novo, teste). */
export function tapFeedbackConfig(): { level: number; sound: boolean } {
  return { level: Math.max(VIBRATIONS.indexOf(vibration()), 0), sound: soundOn() };
}

/**
 * iPhone: "Teclado novo" — as letras desenhadas e tocadas pelo próprio iPhone (UIKit,
 * ios/CorretorKeyboardExtension/NativeKeys), com o mesmo corretor e as teclas nos lugares do teclado do iPhone. Fica no
 * aparelho (não vai para a nuvem nem sai ao trocar de conta); ligado por padrão.
 */
export const nativeKeysOn = () => Repo.getNativeKeysTest();
export const setNativeKeys = (on: boolean) => Repo.setNativeKeysTest(on);

/** Vibração e som de uma tecla, conforme as configurações. Lidas a cada toque (mudam no app). */
export function keyTapFeedback(kind: TapSound) {
  const level = VIBRATIONS.indexOf(vibration());
  const sound = soundOn();
  if (level <= 0 && !sound) return;
  KeyboardBridge.keyFeedback(Math.max(level, 0), sound ? kind : '');
}

// ── Tamanho das teclas (para quem enxerga ou acerta menos: teclas maiores) ──

export const KEY_SIZES = ['compact', 'normal', 'large', 'xlarge'] as const;
export type KeySize = (typeof KEY_SIZES)[number];
export const keySize = (): KeySize => pick(K.keySize, KEY_SIZES, 'normal');
export const setKeySize = (v: KeySize) => {
  storage.set(K.keySize, v);
  applyKeySize();
};

/** Altura a mais (dp) no teclado de letras e o tamanho das letras em cada opção. */
const KEY_SIZE_SPECS: Record<KeySize, { extraDp: number; font: number }> = {
  compact: { extraDp: -40, font: 0.92 },
  normal: { extraDp: 0, font: 1 },
  large: { extraDp: 60, font: 1.15 },
  xlarge: { extraDp: 120, font: 1.3 },
};
export const keyFontScale = () => KEY_SIZE_SPECS[keySize()].font;
/** Quanto cada fileira cresce (para a prévia na tela de configurações). */
export const keyHeightExtra = (size: KeySize) => KEY_SIZE_SPECS[size].extraDp / 4;

/** Manda a altura do teclado para o lado nativo (o teclado cresce junto com as teclas). */
export function applyKeySize(): Promise<boolean> {
  return KeyboardBridge.setKeySizeExtra(KEY_SIZE_SPECS[keySize()].extraDp).catch(() => false);
}

// ── Espaço embaixo do teclado (Android 15+) ───────────────────────────────

/**
 * O teclado calcula sozinho o espaço para a barra de navegação de cada celular.
 * Se em algum aparelho a barra cobrir as teclas (ou sobrar espaço), a pessoa ajusta.
 */
export const BOTTOM_SPACES = ['less', 'auto', 'more', 'most'] as const;
export type BottomSpace = (typeof BOTTOM_SPACES)[number];
const BOTTOM_SPACE_DP: Record<BottomSpace, number> = { less: -16, auto: 0, more: 16, most: 32 };
export const bottomSpace = (): BottomSpace => pick(K.bottomSpace, BOTTOM_SPACES, 'auto');
export const setBottomSpace = (v: BottomSpace) => {
  if (v === 'auto') storage.delete(K.bottomSpace);
  else storage.set(K.bottomSpace, v);
  applyBottomSpace();
};
export function applyBottomSpace(): Promise<boolean> {
  return KeyboardBridge.setBottomSpaceExtra(BOTTOM_SPACE_DP[bottomSpace()]).catch(() => false);
}

// ── Idiomas que o botão de idioma do teclado alterna ─────────────────────

const ALL_LANGS = LANGUAGES.map(l => l.id) as Lang[];
export function typingLanguages(): Lang[] {
  try {
    const list = JSON.parse(storage.getString(K.languages) ?? 'null');
    const langs = Array.isArray(list) ? ALL_LANGS.filter(l => list.includes(l)) : [];
    return langs.length ? langs : ALL_LANGS;
  } catch {
    return ALL_LANGS;
  }
}
export function setTypingLanguages(langs: Lang[]) {
  const valid = ALL_LANGS.filter(l => langs.includes(l));
  if (!valid.length) return;
  storage.set(K.languages, JSON.stringify(valid));
  applyTypingLanguages();
}
function applyTypingLanguages() {
  const langs = typingLanguages();
  setEnabledTypingLanguages(langs);
  // O idioma que a pessoa escolheu da última vez (o teclado abre nele)
  const saved = savedTypingLanguage();
  if (saved && saved !== getTypingLanguage()) setTypingLanguage(saved);
  // O idioma de agora foi desligado: passa para o primeiro ligado
  if (!langs.includes(getTypingLanguage())) setTypingLanguage(langs[0]);
}

/**
 * Idioma em que o teclado digita, escolhido pela pessoa. Fica guardado (e vai na
 * cópia na nuvem): o teclado abre nele, em vez de voltar ao idioma do perfil.
 * null = nunca escolheu (vale o idioma de venda do perfil).
 */
export function savedTypingLanguage(): Lang | null {
  const v = storage.getString(K.typingLang) as Lang | undefined;
  return v && ALL_LANGS.includes(v) && typingLanguages().includes(v) ? v : null;
}

/** A pessoa trocou o idioma (botão do teclado): passa a digitar nele e guarda. */
export function chooseTypingLanguage(lang: Lang) {
  storage.set(K.typingLang, lang);
  setTypingLanguage(lang);
}

/** Mudou o idioma ou o mercado no perfil: o teclado passa a seguir o perfil de novo. */
export function forgetTypingLanguage() {
  storage.delete(K.typingLang);
}

// ── Assinatura (entra com um toque na barra de sugestões) ─────────────────

export const signature = () => storage.getString(K.signature) ?? '';
export const setSignature = (text: string) => {
  const v = text.trim();
  if (v) storage.set(K.signature, v);
  else storage.delete(K.signature);
};

// ── Tom de pele dos emojis ───────────────────────────────────────────────

/** '' = amarelo (padrão); os outros são os modificadores de tom do Unicode. */
export const SKIN_TONES = ['', '🏻', '🏼', '🏽', '🏾', '🏿'] as const;
export type SkinTone = (typeof SKIN_TONES)[number];
export const skinTone = (): SkinTone => pick(K.skinTone, SKIN_TONES.filter(Boolean), '' as SkinTone);
export const setSkinTone = (v: SkinTone) => (v ? storage.set(K.skinTone, v) : storage.delete(K.skinTone));

/** Emojis de pessoas e mãos que aceitam tom de pele (o 1º caractere do emoji). */
const TONE_BASES = new Set(
  Array.from(
    '👋🤚🖐✋🖖🫱🫲🫳🫴👌🤌🤏✌🤞🫰🤟🤘🤙👈👉👆🖕👇☝🫵👍👎✊👊🤛🤜👏🙌🫶👐🤲🤝🙏✍💅🤳💪🦵🦶👂🦻👃👶🧒👦👧🧑👱👨🧔👩🧓👴👵🙍🙎🙅🙆💁🙋🧏🙇🤦🤷👮🕵💂🥷👷🫅🤴👸👳👲🧕🤵👰🤰🫃🫄🤱👼🎅🤶🦸🦹🧙🧚🧛🧜🧝💆💇🚶🧍🧎🏃💃🕺🕴🧗🏇🏂🏌🏄🚣🏊⛹🏋🚴🚵🤸🤽🤾🤹🧘🛀🛌',
  ),
);

/** O emoji com o tom escolhido (os que não têm tom ficam como estão). */
export function withSkinTone(emoji: string, tone: SkinTone = skinTone()): string {
  if (!tone) return emoji;
  const chars = Array.from(emoji);
  if (!TONE_BASES.has(chars[0]) || SKIN_TONES.includes(chars[1] as SkinTone)) return emoji;
  // O seletor de "desenho colorido" (FE0F) sai: o tom já faz o emoji ser colorido
  const rest = chars[1] === '️' ? chars.slice(2) : chars.slice(1);
  return [chars[0], tone, ...rest].join('');
}

// ── Aplicar ao abrir o teclado e cópia na nuvem ──────────────────────────

/** Lê de novo as configurações (o app pode ter mudado com o teclado fechado). */
export function applyKeyboardSettings(): Promise<boolean> {
  applyTypingLanguages();
  applyBottomSpace();
  return applyKeySize();
}
applyTypingLanguages();

type Snapshot = Record<string, unknown>;

/** Os ajustes que a pessoa mudou (null = nunca mexeu: os da nuvem valem). */
export function exportKeyboardSettings(): Snapshot | null {
  const out: Snapshot = {};
  for (const [name, key] of Object.entries(K)) {
    if (!storage.contains(key)) continue;
    out[name] = storage.getBoolean(key) ?? storage.getString(key);
  }
  if (storage.contains(KEYBOARD_ACCOUNT_KEYS.menuOrder)) out.menuOrder = Repo.getMenuOrder();
  return Object.keys(out).length ? out : null;
}

/** Recebe os ajustes da cópia na nuvem (só os valores válidos). */
export function importKeyboardSettings(s: Snapshot) {
  for (const [name, key] of Object.entries(K)) {
    const v = s[name];
    if (typeof v === 'boolean' || typeof v === 'string') storage.set(key, v);
    else if (v === undefined) storage.delete(key);
  }
  if (Array.isArray(s.menuOrder)) {
    Repo.setMenuOrder(s.menuOrder.filter((x): x is MenuTab => DEFAULT_MENU_ORDER.includes(x as MenuTab)));
  }
  applyKeyboardSettings();
}

/** Chaves que, mudando, pedem uma nova cópia na nuvem. */
export const KEYBOARD_SETTING_KEYS: string[] = [...Object.values(K), KEYBOARD_ACCOUNT_KEYS.menuOrder];
