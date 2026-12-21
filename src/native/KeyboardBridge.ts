/**
 * Wrapper tipado sobre o NativeModule `KeyboardBridge` (Kotlin / Swift).
 *
 * Centraliza a ponte nativa para que os componentes React nunca acessem
 * NativeModules diretamente — facilita testes (mock) e futura migração para
 * TurboModules (basta trocar a implementação deste arquivo).
 */
import { NativeEventEmitter, NativeModules, Platform } from 'react-native';
import type { LocalMedia, PickBatch } from '../services/mediaUpload';

interface KeyboardBridgeNative {
  insertText(text: string): Promise<boolean>;
  deleteBackward(): Promise<boolean>;
  sendEnter(): Promise<boolean>;
  getInputContext?(): Promise<InputContext>;
  replaceTextBeforeCursor?(count: number, text: string): Promise<boolean>;
  moveCursor?(offset: number): Promise<boolean>;
  moveCursorLines?(lines: number): Promise<boolean>;
  switchKeyboard(): Promise<boolean>;
  setExpanded?(expanded: boolean): Promise<boolean>;
  setHeightMode?(mode: HeightMode): Promise<boolean>;
  setKeyboardHeight?(dp: number): Promise<boolean>;
  getKeyboardHeights?(): Promise<KeyboardHeights>;
  hapticLongPress?(): Promise<boolean>;
  hapticCursorMode?(): Promise<boolean>;
  /** Tique leve a cada passo do cursor (espaço arrastado), como no teclado da Apple. */
  hapticTick?(): Promise<boolean>;
  /** Tamanho das teclas: dp a mais (ou a menos) no teclado de letras. */
  setKeySizeExtra?(dp: number): Promise<boolean>;
  /** Ajuste do topo do teclado em dp: a faixa da setinha (+) e o menu escondido (-). */
  setTopAdjust?(dp: number): Promise<boolean>;
  /** Economia de bateria ligada e celular fraco (pouca memória). */
  getDeviceHints?(): Promise<DeviceHints | null>;
  /** Vibração (0 = nenhuma, 1 fraca, 2 média, 3 forte) e som ('' = sem som) de uma tecla. */
  keyFeedback?(level: number, sound: string): Promise<boolean>;
  getTargetApp(): Promise<string | null>;
  isKeyboardContext(): Promise<boolean>;
  isKeyboardEnabled(): Promise<boolean>;
  isKeyboardSelected(): Promise<boolean>;
  openInputMethodPicker(): Promise<boolean>;
  openKeyboardSettings(): Promise<boolean>;
  // Só existem no Android (diagnóstico de carregamento do IME e envio de arquivos)
  notifyReady?(): void;
  reportError?(message: string): void;
  getContentMimeTypes?(): Promise<string[]>;
  commitImage?(url: string, description: string): Promise<CommitImageResult>;
  shareMedia?(urls: string[]): Promise<ShareResult>;
  shareWithCaption?(urls: string[], caption: string): Promise<ShareResult>;
  shareAsFiles?(urls: string[], names: string[]): Promise<ShareResult>;
  // Só no iPhone: vários arquivos; só fotos são copiadas, e com vídeo vão todos pelo compartilhamento
  shareTogether?(urls: string[], names: string[]): Promise<ShareResult | 'opened'>;
  // Só no iPhone: o áudio vai como áudio, pelo compartilhamento aberto por cima do teclado
  shareAudio?(urls: string[], names: string[]): Promise<'opened'>;
  // Só no iPhone: o teclado precisa do "Acesso Total" para internet, dados do app e copiar fotos
  hasFullAccess?(): Promise<boolean>;
  cancelMedia?(): Promise<boolean>;
  takeUnfinishedVideo?(): Promise<UnfinishedVideo>;
  // Só no iPhone: nomes da agenda e substituições de texto (UILexicon)
  getSystemLexicon?(): Promise<Array<{ input: string; text: string }>>;
  // Só no iPhone, teclado novo (teste): estado do JS para as teclas nativas e o dicionário delas
  setNativeKeysState?(state: NativeKeysState): void;
  setNativeLexicon?(lang: string, text: string): void;
  prefetchMedia?(urls: string[]): Promise<number>;
  openApp?(): Promise<boolean>;
  openUrl?(url: string): Promise<boolean>;
  pickMedia?(source: KeyboardPickSource): Promise<LocalMedia | null>;
  pickMediaMany?(source: KeyboardPickSource): Promise<{ files?: LocalMedia[]; problem?: string | null } | null>;
  requestMicPermission?(): Promise<MicPermission>;
  /** Android: o "voltar" do celular volta uma tela no teclado (true) ou fecha o teclado (false). */
  setBackEnabled?(enabled: boolean): void;
  /** Android (app): cor atrás das barras do sistema, que o app não cobre mais (API 35+). */
  setAppBackground?(color: string): void;
  /** Android (teclado): cor da faixa embaixo do teclado, atrás da barra de navegação (API 35+). */
  setKeyboardBackground?(color: string): void;
  /** Android: o que está copiado (prévia na faixa do corretor) e colar no campo. */
  getClipboard?(): Promise<ClipInfo | null>;
  pasteClipboard?(): Promise<boolean>;
  /** iPhone: o texto copiado, só quando a pessoa pede (precisa do Acesso Total). */
  readClipboardText?(): Promise<string | null>;
  /** Android 15+: espaço embaixo do teclado, para mais (+) ou menos (−), em dp. */
  setBottomSpaceExtra?(dp: number): Promise<boolean>;
  setAutofillArea?(x: number, y: number, width: number, height: number, color: number): void;
}

/** De onde o teclado pega o arquivo da seção Arquivos. */
/** O que o celular diz sobre ele mesmo (modo leve do teclado). */
export interface DeviceHints {
  /** Economia de bateria ligada. */
  powerSave: boolean;
  /** Pouca memória (celular fraco). */
  lowEnd: boolean;
}

/** Tamanho do teclado: normal, intermediário (Atalhos), tela grande ou tradução (normal + a faixa). */
export type HeightMode = 'normal' | 'tall' | 'expanded' | 'translate';

/** Altura do teclado de letras (o mínimo) e a maior possível, em dp. */
export interface KeyboardHeights {
  normal: number;
  max: number;
}

export type KeyboardPickSource = 'gallery' | 'gallery-photo' | 'camera-photo' | 'camera-video' | 'audio' | 'document';

/** Resposta do pedido do microfone (blocked = negou com "não perguntar de novo"). */
export type MicPermission = 'granted' | 'denied' | 'blocked';

/** O que está na área de transferência (Android). */
export interface ClipInfo {
  kind: 'text' | 'image';
  /** Texto copiado (vazio quando é sensível, como uma senha) */
  text?: string;
  /** Miniatura da imagem copiada (file://) */
  preview?: string;
  sensitive: boolean;
  /** Quando foi copiado (ms): identifica a cópia */
  at: number;
}

/**
 * iPhone: o arquivo foi copiado e a pessoa cola no campo (o iOS não deixa o teclado colocar
 * imagem). copied-large = passou do tamanho que o teclado procura mandar: demora mais para aparecer.
 */
export type CopiedResult = 'copied' | 'copied-large';

/** sent = foto entregue na conversa; unsupported = o app só aceita texto (ou outro formato). */
export type CommitImageResult = 'sent' | 'unsupported' | 'failed' | CopiedResult;

/** direct/chooser = Android abriu o compartilhamento. */
export type ShareResult = 'direct' | 'chooser' | CopiedResult;

export const isCopied = (result: CommitImageResult | ShareResult): result is CopiedResult => result === 'copied' || result === 'copied-large';

/**
 * iPhone: o teclado foi fechado no meio de um envio. again = preparava um vídeo, e é só tocar
 * nele de novo (já está baixado); stopped = ainda baixava ou copiava; null = não foi.
 */
export type UnfinishedVideo = 'again' | 'stopped' | null;

/** Texto antes do cursor e tipo do campo (códigos do EditorInfo.inputType do Android). */
export interface InputContext {
  before: string;
  inputType: number;
  /** Texto logo depois do cursor (cursor no meio de uma palavra: a correção troca a palavra inteira). */
  after?: string;
}

/** Cursor mudou de lugar (no iOS vem sem posição). */
/**
 * Teclado novo do iPhone (teste): uma tecla das teclas nativas (KeyconKeysView.swift).
 * `applied`: o iPhone já mexeu no campo (o JS só atualiza a cópia dele).
 */
export type NativeKeyEvent = { seq: number } & (
  | { t: 'char'; v: string; applied: boolean; ts: number; ms?: number }
  | { t: 'delete'; applied: boolean }
  | { t: 'space'; applied: boolean; id?: number; ts: number; ms?: number }
  | { t: 'enter'; ts: number }
  | { t: 'shift'; state: 'off' | 'once' | 'lock' }
  | { t: 'mode'; to: 'alpha' | 'numeric' | 'symbols' }
  | { t: 'emoji' }
  | { t: 'cursor'; phase: 'start' | 'end' }
  | { t: 'sync' }
  | { t: 'show' }
);

/** O que o JS diz às teclas nativas depois de tratar as teclas até `seq`. */
export interface NativeKeysState {
  seq: number;
  shift: 'off' | 'once' | 'lock';
  mode: 'alpha' | 'numeric' | 'symbols';
  /** Palavra antes do cursor (a "tecla invisível" usa). */
  word: string;
  /** O ⌫ pode apagar direto (não há correção para desfazer). */
  deleteFast: boolean;
  /** O que fazer no espaço agora: trocar `count` caracteres por `text` (null = o JS decide). */
  space: { id: number; count: number; text: string; shiftAfter: 'off' | 'once' | 'lock' } | null;
}

export interface SelectionChangeEvent {
  start?: number;
  end?: number;
}

export interface KeyboardShowEvent {
  targetPackage: string | null;
  restarting: boolean;
  inputType?: number;
}

const Native: KeyboardBridgeNative | undefined = NativeModules.KeyboardBridge;

/**
 * iPhone: o teclado abre apps (WhatsApp, o app KEYCON)? Vem do lado nativo
 * (KeyboardViewController.opensApps); com false, os botões voltam ao jeito antigo.
 */
const opensApps = (NativeModules.KeyboardBridge as { opensApps?: boolean } | undefined)?.opensApps !== false;

/** Só no iPhone o teclado roda numa extensão (regras da Apple: copiar e colar mídia). */
const isIosKeyboard = Platform.OS === 'ios' && !!Native?.hasFullAccess;

if (!Native && __DEV__) {
  console.warn(
    `[KeyboardBridge] módulo nativo não encontrado (${Platform.OS}). ` +
      'Verifique se KeyboardBridgePackage foi registrado no MainApplication.',
  );
}

const emitter = Native ? new NativeEventEmitter(NativeModules.KeyboardBridge) : null;

const noop = async () => false;

/** Galeria/câmera aberta pelo teclado (o teclado some até ela fechar). */
/** Voltou da galeria/câmera e ela não respondeu em tanto tempo: dá como cancelado. */
const LOST_PICK_MS = 6000;
let picking = false;
let pickingUntil = 0;
let activeUploads = 0;

/**
 * Abre a galeria/câmera pelo teclado e espera a resposta.
 * A galeria/câmera às vezes fecha sem responder (o sistema encerrou a tela invisível
 * que a abre). Antes o teclado esperava para sempre e os botões de adicionar ficavam
 * sem resposta. Agora: o teclado voltou e passou LOST_PICK_MS sem resposta = cancelou.
 */
function trackPick<T>(open: () => Promise<T | null>): Promise<T | null> {
  picking = true;
  pickingUntil = Date.now() + 60000;
  const native = open();
  let settled = false;
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let hidden = false;
  const offHide = KeyboardBridge.onKeyboardHide(() => {
    hidden = true;
    if (lostTimer) clearTimeout(lostTimer);
    lostTimer = null;
  });
  let offShow: () => void = () => {};
  const lost = new Promise<null>(resolve => {
    offShow = KeyboardBridge.onKeyboardShow(() => {
      if (!hidden || settled) return;
      if (lostTimer) clearTimeout(lostTimer);
      lostTimer = setTimeout(() => resolve(null), LOST_PICK_MS);
    });
  });
  return Promise.race<T | null>([native, lost]).finally(() => {
    settled = true;
    if (lostTimer) clearTimeout(lostTimer);
    offHide();
    offShow();
    picking = false;
    // Carência de 3 s para o Android fechar a Activity e restaurar a janela do IME
    pickingUntil = Date.now() + 3000;
  });
}

const DEFAULT_HEIGHTS: KeyboardHeights = { normal: 350, max: 700 };

export const KeyboardBridge = {
  /** Injeta texto no campo ativo (InputConnection.commitText / insertText). */
  insertText: (text: string) => (Native ? Native.insertText(text) : noop()),
  deleteBackward: () => (Native ? Native.deleteBackward() : noop()),
  sendEnter: () => (Native ? Native.sendEnter() : noop()),
  /** Texto antes do cursor + tipo do campo (maiúscula automática e sugestões). */
  getInputContext: (): Promise<InputContext> =>
    Native?.getInputContext ? Native.getInputContext() : Promise.resolve({ before: '', inputType: 1 }),
  /** Apaga `count` caracteres antes do cursor e insere `text` numa só edição. */
  replaceTextBeforeCursor: (count: number, text: string) =>
    Native?.replaceTextBeforeCursor ? Native.replaceTextBeforeCursor(count, text) : noop(),
  /** Anda com o cursor no campo (espaço arrastado); negativo = para a esquerda. */
  moveCursor: (offset: number) => (Native?.moveCursor ? Native.moveCursor(Math.round(offset)) : noop()),
  /** Espaço arrastado para cima/baixo: sobe (negativo) ou desce linhas no campo. */
  moveCursorLines: (lines: number) => (Native?.moveCursorLines ? Native.moveCursorLines(Math.round(lines)) : noop()),
  /** Volta ao teclado de digitação padrão (tecla 🌐). */
  switchKeyboard: () => (Native ? Native.switchKeyboard() : noop()),
  /** Teclado em tela grande (CRM) ou no tamanho normal. Volta ao normal sozinho a cada campo novo. */
  setExpanded: (expanded: boolean) => (Native?.setExpanded ? Native.setExpanded(expanded) : noop()),
  /** Normal, intermediário (um pouco mais alto, Atalhos) ou tela grande. */
  setHeightMode: (mode: HeightMode) =>
    Native?.setHeightMode ? Native.setHeightMode(mode) : Native?.setExpanded ? Native.setExpanded(mode === 'expanded') : noop(),
  /**
   * Altura exata do teclado em dp (barrinha de puxar das abas, tradução que cresce
   * com o texto); 0 = volta à do modo. Fica entre a normal e a máxima. Volta a 0
   * sozinha quando o teclado fecha: quem usa pede de novo ao reabrir.
   */
  setKeyboardHeight: (dp: number) => (Native?.setKeyboardHeight ? Native.setKeyboardHeight(Math.round(dp)) : noop()),
  /** Altura do teclado de letras e a máxima (em dp). Sem o recurso nativo: valores do Android em pé. */
  getKeyboardHeights: (): Promise<KeyboardHeights> =>
    Native?.getKeyboardHeights ? Native.getKeyboardHeights().catch(() => DEFAULT_HEIGHTS) : Promise.resolve(DEFAULT_HEIGHTS),
  /** Vibração curta de "pegou o item" (segurar para arrastar). Nunca falha. */
  hapticLongPress: () => {
    Native?.hapticLongPress?.().catch(() => {});
  },
  /** Modo cursor ligado (espaço arrastado): vibração dupla, diferente das outras. Nunca falha. */
  hapticCursorMode: () => {
    if (Native?.hapticCursorMode) Native.hapticCursorMode().catch(() => {});
    else Native?.hapticLongPress?.().catch(() => {});
  },
  /**
   * Tique leve de cada passo do cursor no espaço arrastado (como o teclado da Apple).
   * Vale mesmo com a vibração das teclas desligada. Nunca falha.
   */
  hapticTick: () => {
    Native?.hapticTick?.().catch(() => {});
  },
  /** Economia de bateria e celular fraco: o teclado corta os enfeites (modo leve). Nunca falha. */
  getDeviceHints: (): Promise<DeviceHints | null> =>
    Native?.getDeviceHints ? Native.getDeviceHints().catch(() => null) : Promise.resolve(null),
  /** Tamanho das teclas (Configurações do teclado): o teclado cresce ou diminui junto. */
  setKeySizeExtra: (dp: number) => (Native?.setKeySizeExtra ? Native.setKeySizeExtra(Math.round(dp)) : noop()),
  /** O teclado consegue esconder o menu e encolher só nas letras (Android)? */
  canHideMenu: !!Native?.setTopAdjust,
  /** Ajuste do topo em dp: a faixa da setinha (+) e o menu escondido (-). */
  setTopAdjust: (dp: number) => (Native?.setTopAdjust ? Native.setTopAdjust(Math.round(dp)) : noop()),
  /** Vibração e som ao tocar uma tecla. Nunca falha. */
  keyFeedback: (level: number, sound: string) => {
    Native?.keyFeedback?.(level, sound).catch(() => {});
  },
  getTargetApp: () => (Native ? Native.getTargetApp() : Promise.resolve(null)),
  isKeyboardContext: () => (Native ? Native.isKeyboardContext() : Promise.resolve(false)),
  /** Verifica se o KEYCON está ativado no sistema */
  isKeyboardEnabled: () => (Native ? Native.isKeyboardEnabled() : Promise.resolve(false)),
  /** Verifica se o KEYCON é o teclado selecionado atualmente */
  isKeyboardSelected: () => (Native ? Native.isKeyboardSelected() : Promise.resolve(false)),
  /** Abre o seletor rápido de teclados do sistema */
  openInputMethodPicker: () => (Native ? Native.openInputMethodPicker() : noop()),
  /** Abre as configurações de teclado do sistema */
  openKeyboardSettings: () => (Native ? Native.openKeyboardSettings() : noop()),
  /** Avisa o lado nativo que a tela do teclado montou (some o "Carregando..."). */
  notifyReady: () => Native?.notifyReady?.(),
  /** Envia um erro JS para o diagnóstico exibido pelo teclado nativo. */
  reportError: (message: string) => Native?.reportError?.(message),
  /** Formatos de arquivo que o campo em foco aceita receber do teclado (vazio = só texto). */
  getContentMimeTypes: (): Promise<string[]> =>
    Native?.getContentMimeTypes ? Native.getContentMimeTypes() : Promise.resolve([]),
  /**
   * Baixa antes as mídias do catálogo e dos atalhos (Android), em segundo plano
   * e sem atrasar envios. Resolve com quantas já estão prontas no aparelho.
   */
  prefetchMedia: (urls: string[]): Promise<number> =>
    Native?.prefetchMedia ? Native.prefetchMedia(urls) : Promise.resolve(0),
  /** Baixa a foto e entrega direto na conversa (Android). */
  commitImage: (url: string, description: string): Promise<CommitImageResult> =>
    Native?.commitImage ? Native.commitImage(url, description) : Promise.resolve('unsupported'),
  /** Baixa os arquivos e abre o compartilhamento (prioriza o app em foco). */
  shareMedia: (urls: string[]): Promise<ShareResult> =>
    Native?.shareMedia
      ? Native.shareMedia(urls)
      : Promise.reject(new Error('Compartilhamento indisponível neste aparelho.')),

  /**
   * iPhone, vários arquivos: o WhatsApp cola várias fotos, mas só o primeiro vídeo. Só fotos são
   * copiadas; com vídeo, áudio ou documento, o compartilhamento abre com todos ('opened').
   */
  shareTogether:
    isIosKeyboard && Native?.shareTogether ? (urls: string[], names: string[]) => Native.shareTogether!(urls, names) : undefined,

  /**
   * iPhone: o WhatsApp não cola áudio. O teclado baixa e abre o compartilhamento por cima dele
   * mesmo (a pessoa toca no WhatsApp e na conversa). Responde quando ele abriu. Ausente no Android,
   * onde o shareMedia já manda o áudio.
   */
  shareAudio: isIosKeyboard && Native?.shareAudio ? (urls: string[], names: string[]) => Native.shareAudio!(urls, names) : undefined,

  /**
   * Fotos e vídeos como ARQUIVO (documento), na qualidade original, com o nome de cada um.
   * Sem o recurso nativo (versão antiga), vai como o envio normal.
   */
  shareAsFiles: (urls: string[], names: string[]): Promise<ShareResult> =>
    Native?.shareAsFiles
      ? Native.shareAsFiles(urls, names)
      : Native?.shareMedia
        ? Native.shareMedia(urls)
        : Promise.reject(new Error('Compartilhamento indisponível neste aparelho.')),

  /** O teclado consegue abrir a galeria e a câmera (Android)? No iPhone, só pelo app. */
  canPickMedia: !!Native?.pickMedia,
  /** O teclado pode usar o microfone (Android)? A Apple proíbe microfone em teclados. */
  canUseMic: !!Native?.requestMicPermission,
  /**
   * Abre a galeria ou a câmera por cima da conversa e devolve o arquivo no
   * aparelho (null = cancelou). O teclado some enquanto a galeria está aberta.
   */
  pickMedia: (source: KeyboardPickSource): Promise<LocalMedia | null> => {
    if (!Native?.pickMedia) return Promise.reject(new Error('No iPhone, adicione fotos, vídeos e áudios pelo app KEYCON.'));
    const native = Native;
    return trackPick(() => native.pickMedia!(source));
  },
  /**
   * Como o pickMedia, mas a pessoa escolhe VÁRIOS de uma vez (galeria e
   * "Arquivos" do Locker). `problem` = alguns ficaram de fora.
   */
  pickMediaMany: (source: KeyboardPickSource): Promise<PickBatch | null> => {
    if (!Native?.pickMediaMany) {
      // App antigo sem a função nova: um de cada vez
      return KeyboardBridge.pickMedia(source).then(one => (one ? { files: [one] } : null));
    }
    const native = Native;
    return trackPick(() => native.pickMediaMany!(source)).then(batch => (batch ? { files: batch.files ?? [], problem: batch.problem ?? undefined } : null));
  },
  /** A galeria/câmera está aberta ou o teclado ainda está voltando dela ou enviando arquivo? */
  isPickingMedia: () => picking || Date.now() < pickingUntil || activeUploads > 0,
  /** Marca que um upload de mídia está em andamento no teclado */
  setMediaUploading: (uploading: boolean) => {
    if (uploading) activeUploads++;
    else activeUploads = Math.max(0, activeUploads - 1);
  },
  /**
   * Permissão do microfone pedida de dentro do teclado (abre o pedido do
   * Android por cima da conversa; o teclado some até a pessoa responder).
   */
  requestMicPermission: (): Promise<MicPermission> => {
    if (!Native?.requestMicPermission) return Promise.resolve('denied');
    picking = true;
    pickingUntil = Date.now() + 60000;
    return Native.requestMicPermission().finally(() => {
      picking = false;
      pickingUntil = Date.now() + 3000;
    });
  },

  /**
   * Foto com legenda (ficha do produto): baixa e abre o compartilhamento com o
   * texto junto. No WhatsApp, a foto e o texto vão numa mensagem só.
   */
  shareWithCaption: (urls: string[], caption: string): Promise<ShareResult> =>
    Native?.shareWithCaption
      ? Native.shareWithCaption(urls, caption)
      : Promise.reject(new Error('Compartilhamento indisponível neste aparelho.')),

  /** Abre um link (ex.: a conversa do cliente no WhatsApp, https://wa.me/...). */
  openUrl: (url: string): Promise<boolean> =>
    Native?.openUrl && opensApps ? Native.openUrl(url) : Promise.reject(new Error('Não foi possível abrir o link.')),

  /** Abre o app KEYCON (ex.: para fazer login). */
  openApp: (): Promise<boolean> => (Native?.openApp && opensApps ? Native.openApp() : noop()),
  /** O teclado consegue abrir o app e outros apps (WhatsApp)? */
  canOpenApp: !!Native?.openApp && opensApps,
  /** O teclado é o do iPhone (extensão: mídia vai pelo app ou copiada). */
  isIosKeyboard,
  /** iPhone: o "Acesso Total" está ligado? (no Android é sempre sim) */
  hasFullAccess: (): Promise<boolean> =>
    Native?.hasFullAccess ? Native.hasFullAccess().catch(() => true) : Promise.resolve(true),
  /**
   * iPhone: os nomes da agenda e as substituições de texto da pessoa (Ajustes › Teclado ›
   * Substituição de Texto), para o corretor. Sem o recurso (Android, versão antiga): lista vazia.
   */
  getSystemLexicon: (): Promise<Array<{ input: string; text: string }>> =>
    Native?.getSystemLexicon ? Native.getSystemLexicon().catch(() => []) : Promise.resolve([]),
  /** Teclado novo do iPhone (teste): estado do JS para as teclas nativas (sem resposta). */
  setNativeKeysState: (state: NativeKeysState) => Native?.setNativeKeysState?.(state),
  /** Teclado novo do iPhone (teste): dicionário da "tecla invisível" ("chave\trank" por linha). */
  setNativeLexicon: (lang: string, text: string) => Native?.setNativeLexicon?.(lang, text),
  onNativeKey(cb: (e: NativeKeyEvent) => void) {
    const sub = emitter?.addListener('onNativeKey', cb);
    return () => sub?.remove();
  },

  onKeyboardShow(cb: (e: KeyboardShowEvent) => void) {
    const sub = emitter?.addListener('onKeyboardShow', cb);
    return () => sub?.remove();
  },
  /** replaced (iPhone): só trocou de tela por dentro, e o teclado continua aberto. */
  onKeyboardHide(cb: (e?: { replaced?: boolean } | null) => void) {
    const sub = emitter?.addListener('onKeyboardHide', cb);
    return () => sub?.remove();
  },
  onSelectionChange(cb: (e: SelectionChangeEvent) => void) {
    const sub = emitter?.addListener('onSelectionChange', cb);
    return () => sub?.remove();
  },
  onFocusDeviceField(cb: () => void) {
    const sub = emitter?.addListener('onFocusDeviceField', cb);
    return () => sub?.remove();
  },
  /** Alguma tela do teclado tem para onde voltar? (o Android então entrega o "voltar" ao JS) */
  setBackEnabled: (enabled: boolean) => Native?.setBackEnabled?.(enabled),
  /** Android (app): a cor atrás da barra de status e da de navegação segue o tema do app. */
  setAppBackground: (color: string) => Native?.setAppBackground?.(color),
  /** Android (teclado): a faixa embaixo do teclado (barra de navegação) na cor do teclado. */
  setKeyboardBackground: (color: string) => Native?.setKeyboardBackground?.(color),
  /**
   * Área de transferência: a cópia de agora, para o "Colar" na faixa do corretor.
   * iPhone: só diz que há texto copiado (sem o texto, que só é lido ao colar).
   */
  canUseClipboard: !!Native?.getClipboard,
  getClipboard: (): Promise<ClipInfo | null> => (Native?.getClipboard ? Native.getClipboard() : Promise.resolve(null)),
  pasteClipboard: (): Promise<boolean> => (Native?.pasteClipboard ? Native.pasteClipboard() : Promise.resolve(false)),
  /** Android 15+: ajuste do espaço embaixo do teclado (Configurações do teclado). */
  setBottomSpaceExtra: (dp: number): Promise<boolean> =>
    Native?.setBottomSpaceExtra ? Native.setBottomSpaceExtra(dp) : Promise.resolve(false),
  /**
   * O texto copiado agora, quando a pessoa pede ("Colar e traduzir"). Android: a cópia
   * que o teclado acompanha; iPhone: lê na hora (Acesso Total; o iPhone pode perguntar
   * "Permitir colar?"). null = nada de texto copiado.
   */
  readClipboardText: async (): Promise<string | null> => {
    if (Native?.readClipboardText) return Native.readClipboardText();
    if (Native?.getClipboard) {
      const clip = await Native.getClipboard();
      return clip?.kind === 'text' && !clip.sensitive && clip.text ? clip.text : null;
    }
    return null;
  },
  /** iPhone: para o envio em andamento (baixar e preparar o vídeo); ele termina com o código E_CANCELLED. */
  cancelMedia: (): Promise<boolean> => (isIosKeyboard && Native?.cancelMedia ? Native.cancelMedia() : Promise.resolve(false)),
  /** iPhone: o teclado foi fechado no meio de um envio, há pouco? (responde uma vez só) */
  takeUnfinishedVideo: (): Promise<UnfinishedVideo> =>
    isIosKeyboard && Native?.takeUnfinishedVideo ? Native.takeUnfinishedVideo() : Promise.resolve(null),
  /** iPhone: andamento do envio (baixar e preparar o vídeo), de 0 a 1. */
  onMediaProgress(cb: (e: { phase: 'download' | 'optimize'; progress: number }) => void) {
    const sub = isIosKeyboard ? emitter?.addListener('onMediaProgress', cb) : undefined;
    return () => sub?.remove();
  },
  onClipboard(cb: (clip: ClipInfo) => void) {
    const sub = emitter?.addListener('onClipboard', cb);
    return () => sub?.remove();
  },
  /**
   * Onde fica a faixa do corretor (dp, relativo ao teclado) e a cor dela: o Android
   * mostra ali as sugestões do preenchimento automático (e-mails, endereços).
   * null = o teclado de letras saiu da tela.
   */
  setAutofillArea: (area: { x: number; y: number; width: number; height: number; color: number } | null) =>
    Native?.setAutofillArea?.(area?.x ?? 0, area?.y ?? 0, area?.width ?? 0, area?.height ?? 0, area?.color ?? 0),
  /** "Voltar" do celular com uma tela do teclado aberta (só chega quando setBackEnabled(true)). */
  onBackPressed(cb: () => void) {
    const sub = emitter?.addListener('onBackPressed', cb);
    return () => sub?.remove();
  },
};

export const WHATSAPP_PACKAGES = ['com.whatsapp', 'com.whatsapp.w4b'];
