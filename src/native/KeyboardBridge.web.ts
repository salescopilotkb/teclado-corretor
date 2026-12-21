/**
 * KeyboardBridge — versão WEB (usada só no site de testes, via Vite).
 *
 * No celular, o teclado escreve no campo do WhatsApp pelo Android/iOS. Na web,
 * a página de testes registra aqui um "host" (o campo de mensagem da conversa
 * simulada) e o teclado escreve nele. Mesma API do KeyboardBridge.ts.
 */
import type { LocalMedia, PickBatch } from '../services/mediaUpload';
import { captureWithCamera, pickAudioFile, pickDocument, pickDocuments, pickFromGallery, pickPhotoOrVideo, pickPhotosOrVideos } from './MediaPicker';
import { IOS_SIMULATION } from './platformSim';
import { t } from '../i18n';

export interface KeyboardShowEvent {
  targetPackage: string | null;
  restarting: boolean;
  inputType?: number;
}

export type CopiedResult = 'copied' | 'copied-large';
export type CommitImageResult = 'sent' | 'unsupported' | 'failed' | CopiedResult;

export type ShareResult = 'direct' | 'chooser' | CopiedResult;
export const isCopied = (result: CommitImageResult | ShareResult): result is CopiedResult => result === 'copied' || result === 'copied-large';
export type UnfinishedVideo = 'again' | 'stopped' | null;

export type HeightMode = 'normal' | 'tall' | 'expanded' | 'translate';
export interface KeyboardHeights {
  normal: number;
  max: number;
}

export type KeyboardPickSource = 'gallery' | 'gallery-photo' | 'camera-photo' | 'camera-video' | 'audio' | 'document';

export type MicPermission = 'granted' | 'denied' | 'blocked';

export interface InputContext {
  before: string;
  inputType: number;
  /** Texto logo depois do cursor (correção da palavra inteira). */
  after?: string;
}

export interface SelectionChangeEvent {
  start?: number;
  end?: number;
}

/** Campo de texto que recebe o que o teclado digita (a conversa de teste). */
export interface WebKeyboardTarget {
  insert(text: string): void;
  /** Apaga 1 caractere; false quando não há o que apagar. */
  deleteBackward(): boolean;
  enter(): void;
  /** Texto antes do cursor no campo de teste. */
  textBeforeCursor(): string;
  /** Texto depois do cursor (a correção troca a palavra inteira com o cursor no meio dela). */
  textAfterCursor?(): string;
  /** Anda com o cursor (negativo = para a esquerda), em caracteres. */
  moveCursor?(offset: number): boolean;
  moveCursorLines?(lines: number): boolean;
  /** Envia fotos/vídeos na conversa de teste (com legenda embaixo, como no WhatsApp). */
  sendMedia?(urls: string[], caption?: string): void;
}

let target: WebKeyboardTarget | null = null;
let openAppHandler: (() => void) | null = null;
let expandHandler: ((mode: HeightMode) => void) | null = null;
let topAdjustHandler: ((dp: number) => void) | null = null;
let customHeightHandler: ((px: number) => void) | null = null;
let heightsProvider: (() => KeyboardHeights) | null = null;
const showListeners = new Set<(e: KeyboardShowEvent) => void>();
const hideListeners = new Set<() => void>();
const selectionListeners = new Set<(e: SelectionChangeEvent) => void>();
const deviceFocusListeners = new Set<() => void>();
const backListeners = new Set<() => void>();
let backEnabled = false;

/** Usado pela página de testes para conectar a conversa simulada ao teclado. */
export const WebKeyboardHost = {
  attach(t: WebKeyboardTarget) {
    target = t;
    return () => {
      if (target === t) target = null;
    };
  },
  /** O teclado "apareceu" (recarrega catálogo, atalhos e login). */
  show() {
    showListeners.forEach(cb => cb({ targetPackage: 'com.whatsapp', restarting: false }));
  },
  hide() {
    hideListeners.forEach(cb => cb());
  },
  /** O usuário clicou ou focou no campo de texto do dispositivo (conversa). */
  focusDeviceField() {
    deviceFocusListeners.forEach(cb => cb());
  },
  /** O cursor do campo de teste mudou por fora do teclado (clique, colar...). */
  selectionChanged() {
    selectionListeners.forEach(cb => cb({}));
  },
  /** "Voltar" do celular (na página de teste: tecla Esc). true = o teclado voltou uma tela. */
  pressBack() {
    if (!backEnabled) return false;
    backListeners.forEach(cb => cb());
    return true;
  },
  /** O que fazer quando o teclado pede para abrir o app (ex.: login). */
  onOpenApp(handler: () => void) {
    openAppHandler = handler;
  },
  /** A página de teste aumenta a área do teclado (CRM e Agenda em tela grande). */
  onExpandedChange(handler: (mode: HeightMode) => void) {
    expandHandler = handler;
  },
  /** Ajuste do topo do teclado (setinha e menu escondido), em px a mais ou a menos. */
  onTopAdjust(handler: (dp: number) => void) {
    topAdjustHandler = handler;
  },
  /** Altura exata pedida pelo teclado (px; 0 = a do modo) e de onde ler o normal e o máximo. */
  onCustomHeight(handler: (px: number) => void, heights: () => KeyboardHeights) {
    customHeightHandler = handler;
    heightsProvider = heights;
  },
};

/** Seletor de arquivos aberto pelo teclado (mesma API do KeyboardBridge.ts). */
let picking = false;
let pickingUntil = 0;
let activeUploads = 0;

const unavailable = (what: string) =>
  Promise.reject(new Error(t('{what} funciona só no celular. Use "segurar" para enviar o link.', { what: t(what) })));

export const KeyboardBridge = {
  insertText: async (text: string) => {
    if (!target) return false;
    target.insert(text);
    return true;
  },
  deleteBackward: async () => (target ? target.deleteBackward() : false),
  sendEnter: async () => {
    target?.enter();
    return !!target;
  },
  getInputContext: async (): Promise<InputContext> => ({
    before: target ? target.textBeforeCursor().slice(-200) : '',
    after: target?.textAfterCursor ? target.textAfterCursor().slice(0, 60) : '',
    inputType: 1,
  }),
  replaceTextBeforeCursor: async (count: number, text: string) => {
    if (!target) return false;
    for (let i = 0; i < count; i++) target.deleteBackward();
    target.insert(text);
    return true;
  },
  /** Espaço arrastado: anda com o cursor no campo de teste. */
  moveCursorLines: async (lines: number) => {
    const ok = target?.moveCursorLines?.(lines) ?? false;
    if (ok) selectionListeners.forEach(cb => cb({}));
    return ok;
  },
  moveCursor: async (offset: number) => {
    const ok = target?.moveCursor?.(offset) ?? false;
    if (ok) selectionListeners.forEach(cb => cb({}));
    return ok;
  },
  // No celular, a tecla 🌐 troca para outro teclado do sistema
  switchKeyboard: async () => false,
  /** Página de teste: o teclado cresce sobre a conversa, como no celular. */
  setExpanded: async (expanded: boolean) => {
    expandHandler?.(expanded ? 'expanded' : 'normal');
    return !!expandHandler;
  },
  setHeightMode: async (mode: HeightMode) => {
    expandHandler?.(mode);
    return !!expandHandler;
  },
  setKeyboardHeight: async (dp: number) => {
    customHeightHandler?.(dp > 0 ? Math.round(dp) : 0);
    return !!customHeightHandler;
  },
  getKeyboardHeights: async (): Promise<KeyboardHeights> => heightsProvider?.() ?? { normal: 350, max: 700 },
  /** Modo cursor: toque duplo, no navegador do celular (no computador não faz nada). */
  hapticCursorMode: () => {
    (globalThis as { navigator?: { vibrate?: (p: number[]) => boolean } }).navigator?.vibrate?.([15, 60, 35]);
  },
  /** No navegador do celular, a vibração da página (no computador não faz nada). */
  hapticLongPress: () => {
    (globalThis as { navigator?: { vibrate?: (ms: number) => boolean } }).navigator?.vibrate?.(30);
  },
  /** Na web: nada a dizer (o computador não economiza bateria para o teclado). */
  getDeviceHints: async () => null,
  /** Na web a altura é a do simulador: só o tamanho das letras muda. */
  setKeySizeExtra: async (_dp: number) => false,
  /** Na página de testes o teclado também esconde o menu e encolhe. */
  canHideMenu: true,
  setTopAdjust: async (dp: number) => {
    topAdjustHandler?.(Math.round(dp));
    return !!topAdjustHandler;
  },
  /** No navegador do celular, a vibração da página (sem som). */
  keyFeedback: (level: number, _sound: string) => {
    if (level > 0) (globalThis as { navigator?: { vibrate?: (ms: number) => boolean } }).navigator?.vibrate?.([0, 8, 15, 30][level] ?? 15);
  },
  getTargetApp: async (): Promise<string | null> => (target ? 'com.whatsapp' : null),
  isKeyboardContext: async () => !!target,
  isKeyboardEnabled: async () => false,
  isKeyboardSelected: async () => false,
  openInputMethodPicker: async () => false,
  openKeyboardSettings: async () => false,
  notifyReady: () => {},
  reportError: (message: string) => console.error('[KEYCON]', message),
  // Na web o campo de teste só aceita texto: fotos caem no envio do link
  getContentMimeTypes: async (): Promise<string[]> => [],
  // Como no iPhone (?ios): o teclado copia o arquivo e a pessoa cola no campo
  // Conversa de teste: a foto (ou vídeo) chega como mensagem, com a legenda embaixo, como no WhatsApp.
  // No ?ios o teclado só copia o arquivo, como no iPhone.
  commitImage: async (url: string, _description: string): Promise<CommitImageResult> => {
    if (IOS_SIMULATION) return 'copied';
    if (!target?.sendMedia) return 'unsupported';
    target.sendMedia([url]);
    return 'sent';
  },
  shareMedia: (urls: string[]): Promise<ShareResult> => {
    if (IOS_SIMULATION) return Promise.resolve('copied');
    if (!target?.sendMedia) return unavailable('O compartilhamento de arquivos');
    target.sendMedia(urls);
    return Promise.resolve('direct');
  },
  shareAsFiles: (urls: string[], _names: string[]): Promise<ShareResult> => {
    if (IOS_SIMULATION) return Promise.resolve('copied');
    if (!target?.sendMedia) return unavailable('O envio como arquivo');
    target.sendMedia(urls);
    return Promise.resolve('direct');
  },
  shareWithCaption: (urls: string[], caption: string): Promise<ShareResult> => {
    if (IOS_SIMULATION) {
      target?.insert(caption);
      return Promise.resolve('copied');
    }
    if (!target?.sendMedia) return unavailable('O envio de foto com texto');
    target.sendMedia(urls, caption);
    return Promise.resolve('direct');
  },
  // Na web os arquivos não são guardados no aparelho
  prefetchMedia: async (_urls: string[]) => 0,
  // Na web o seletor de arquivos do navegador faz o papel da galeria (no iPhone o teclado não abre a galeria)
  canPickMedia: !IOS_SIMULATION,
  canUseMic: !IOS_SIMULATION,
  pickMedia: (source: KeyboardPickSource): Promise<LocalMedia | null> => {
    if (IOS_SIMULATION) return Promise.reject(new Error('No iPhone, adicione fotos, vídeos e áudios pelo app KEYCON.'));
    picking = true;
    pickingUntil = Date.now() + 60000;
    const pick =
      source === 'gallery'
        ? pickPhotoOrVideo()
        : source === 'gallery-photo'
          ? pickFromGallery('image')
          : source === 'audio'
            ? pickAudioFile()
            : source === 'document'
              ? pickDocument()
              : captureWithCamera(source === 'camera-video' ? 'video' : 'image');
    return pick.finally(() => {
      picking = false;
      pickingUntil = Date.now() + 3000;
    });
  },
  /** Vários de uma vez (galeria e "Arquivos" do Locker). */
  pickMediaMany: (source: KeyboardPickSource): Promise<PickBatch | null> => {
    if (IOS_SIMULATION) return Promise.reject(new Error('No iPhone, adicione fotos, vídeos e áudios pelo app KEYCON.'));
    if (source !== 'gallery' && source !== 'document') {
      return KeyboardBridge.pickMedia(source).then(one => (one ? { files: [one] } : null));
    }
    picking = true;
    pickingUntil = Date.now() + 60000;
    return (source === 'gallery' ? pickPhotosOrVideos() : pickDocuments()).finally(() => {
      picking = false;
      pickingUntil = Date.now() + 3000;
    });
  },
  isPickingMedia: () => picking || Date.now() < pickingUntil || activeUploads > 0,
  setMediaUploading: (uploading: boolean) => {
    if (uploading) activeUploads++;
    else activeUploads = Math.max(0, activeUploads - 1);
  },
  // Na web o próprio navegador pede o microfone ao gravar
  requestMicPermission: async (): Promise<MicPermission> => 'granted',
  // Na web, numa aba nova
  openUrl: async (url: string) => {
    (globalThis as { open?: (url: string, target: string) => unknown }).open?.(url, '_blank');
    return true;
  },
  openApp: async () => {
    openAppHandler?.();
    return !!openAppHandler;
  },
  canOpenApp: !IOS_SIMULATION,
  hasFullAccess: async () => true,
  // A versão web não tem agenda nem substituições de texto do iPhone
  getSystemLexicon: async (): Promise<Array<{ input: string; text: string }>> => [],
  // Teclado novo do iPhone (teste): não existe na web
  setNativeKeysState: (_state: unknown) => {},
  setNativeLexicon: (_lang: string, _text: string) => {},
  onNativeKey(_cb: (e: never) => void) {
    return () => {};
  },

  onKeyboardShow(cb: (e: KeyboardShowEvent) => void) {
    showListeners.add(cb);
    return () => {
      showListeners.delete(cb);
    };
  },
  onKeyboardHide(cb: (e?: { replaced?: boolean } | null) => void) {
    hideListeners.add(cb);
    return () => {
      hideListeners.delete(cb);
    };
  },
  onSelectionChange(cb: (e: SelectionChangeEvent) => void) {
    selectionListeners.add(cb);
    return () => {
      selectionListeners.delete(cb);
    };
  },
  onFocusDeviceField(cb: () => void) {
    deviceFocusListeners.add(cb);
    return () => {
      deviceFocusListeners.delete(cb);
    };
  },
  /** Web: não há preenchimento automático do Android. */
  setAutofillArea: (_area: { x: number; y: number; width: number; height: number; color: number } | null) => {},
  setAppBackground: (_color: string) => undefined,
  setKeyboardBackground: (_color: string) => undefined,
  canUseClipboard: false,
  getClipboard: (): Promise<null> => Promise.resolve(null),
  setBottomSpaceExtra: (_dp: number): Promise<boolean> => Promise.resolve(false),
  /** Site de testes: a área de transferência do navegador (pede permissão). */
  readClipboardText: async (): Promise<string | null> => {
    try {
      const nav = (globalThis as { navigator?: { clipboard?: { readText?: () => Promise<string> } } }).navigator;
      return (await nav?.clipboard?.readText?.()) || null;
    } catch {
      return null;
    }
  },
  pasteClipboard: (): Promise<boolean> => Promise.resolve(false),
  onClipboard: (_cb: (clip: never) => void) => () => undefined,
  cancelMedia: (): Promise<boolean> => Promise.resolve(false),
  takeUnfinishedVideo: (): Promise<UnfinishedVideo> => Promise.resolve(null),
  onMediaProgress: (_cb: (e: { phase: 'download' | 'optimize'; progress: number }) => void) => () => undefined,
  setBackEnabled: (enabled: boolean) => {
    backEnabled = enabled;
  },
  onBackPressed(cb: () => void) {
    backListeners.add(cb);
    return () => {
      backListeners.delete(cb);
    };
  },
};

export const WHATSAPP_PACKAGES = ['com.whatsapp', 'com.whatsapp.w4b'];
