/**
 * Abrir o app numa tela: o teclado pede (botão da nuvem → aba Locker, "+ Novo produto"
 * no iPhone → cadastro no app, áudio que não colou no iPhone → o app entrega ao WhatsApp)
 * e o app vai direto para lá. Sem login, o pedido fica guardado até a pessoa entrar.
 *
 * O pedido fica gravado no armazenamento que o app e o teclado dividem, e o app o
 * consome ao abrir e ao voltar para a frente. Assim ele chega mesmo quando o app
 * estava fechado: no Android o teclado roda no mesmo JavaScript do app, e o link
 * keycon://locker sozinho se perdia quando o app abria do zero (ele subia antes de
 * conseguir ler o link e ficava no Início). O link continua valendo (abre o app e
 * serve para quem chamar keycon://locker de fora).
 */
import { AppState, Linking } from 'react-native';
import { getLaunchUrl } from '../native/launchUrl';
import { storage } from '../storage/storage';
import { parseMuseLink } from '../muse/muse';
import type { MuseRequest } from '../muse/muse';

/** Abas do app que o teclado pode abrir. 'shortcuts' = Atalhos (submenu do Início). */
export type AppLinkTab = 'files' | 'products' | 'agenda' | 'clients' | 'shortcuts';

/** O que fazer ao chegar na tela. */
export type AppLinkAction =
  /** Abre o cadastro de um produto novo (opcional: já na pasta). */
  | { type: 'new-product'; folderId?: string }
  /** Abre os Áudios prontos para gravar; ao parar, o áudio salva sozinho. */
  | { type: 'audio-shortcut' }
  /**
   * iPhone: envia arquivos (e o texto junto) pelo compartilhamento, com o WhatsApp à mão.
   * original = os bytes como estão no Locker ("como arquivo"), não a versão feita para a conversa.
   */
  | { type: 'share'; urls: string[]; caption?: string; original?: boolean }
  /** O Muse pediu para se conectar (keycon://muse?...): abre a tela Permitir. */
  | { type: 'muse'; request: MuseRequest };

export interface AppLinkRequest {
  tab?: AppLinkTab;
  action?: AppLinkAction;
}

const LINKS: Record<string, AppLinkTab> = {
  locker: 'files',
  products: 'products',
  agenda: 'agenda',
  clients: 'clients',
  shortcuts: 'shortcuts',
};
const TABS: readonly AppLinkTab[] = ['files', 'products', 'agenda', 'clients', 'shortcuts'];

/** O link que abre o app na aba Locker. */
export const LOCKER_APP_LINK = 'keycon://locker';

const PENDING_KEY = 'app.pendingTab';
/** Pedido antigo (ex.: o app não abriu) não vale mais: não muda de aba do nada depois. */
const PENDING_TTL_MS = 2 * 60 * 1000;
/** Conectar o Muse: dá tempo de criar a conta ou entrar antes de permitir. */
const MUSE_TTL_MS = 20 * 60 * 1000;

const listeners = new Set<(request: AppLinkRequest) => void>();

/** Lê e apaga o pedido guardado (se ainda valer). */
function takePending(): AppLinkRequest | null {
  const raw = storage.getString(PENDING_KEY);
  if (!raw) return null;
  storage.delete(PENDING_KEY);
  try {
    const { tab, action, at } = JSON.parse(raw) as AppLinkRequest & { at?: number };
    if (typeof at !== 'number' || Date.now() - at >= (action?.type === 'muse' ? MUSE_TTL_MS : PENDING_TTL_MS)) return null;
    const okTab = tab && TABS.includes(tab) ? tab : undefined;
    if (!okTab && !action) return null;
    return { tab: okTab, action };
  } catch {
    // pedido estragado: ignora
  }
  return null;
}

/** Entrega o pedido guardado a quem está ouvindo (o app, logado e já depois do tutorial). */
function deliver() {
  if (!listeners.size) return;
  const request = takePending();
  if (request) listeners.forEach(fn => fn(request));
}

/** Pede para o app abrir a tela e/ou fazer a ação (agora, se o app estiver ouvindo; senão, quando abrir). */
export function requestApp(request: AppLinkRequest): void {
  storage.set(PENDING_KEY, JSON.stringify({ ...request, at: Date.now() }));
  deliver();
}

/** Pede para o app abrir a aba (agora, se o app estiver ouvindo; senão, quando abrir). */
export function requestAppTab(tab: AppLinkTab): void {
  requestApp({ tab });
}

/** O app ouve os pedidos; recebe na hora o que ficou guardado. */
export function onAppLink(fn: (request: AppLinkRequest) => void): () => void {
  listeners.add(fn);
  deliver();
  return () => {
    listeners.delete(fn);
  };
}

/** Só a aba (quem não precisa da ação). */
export function onAppTab(fn: (tab: AppLinkTab) => void): () => void {
  return onAppLink(request => request.tab && fn(request.tab));
}

function handleUrl(url: string | null) {
  const muse = parseMuseLink(url);
  if (muse) {
    requestApp({ action: { type: 'muse', request: muse } });
    return;
  }
  // O pedido do teclado já está guardado (com a ação): entrega esse
  if (storage.getString(PENDING_KEY)) {
    deliver();
    return;
  }
  const m = url?.match(/^(?:keycon|com\.keycon\.app):\/\/([a-z-]+)/i);
  const tab = m ? LINKS[m[1].toLowerCase()] : undefined;
  if (tab) requestAppTab(tab);
}

/** Liga os links keycon://... e confere o pedido guardado ao abrir e ao voltar para o app. */
export function startAppLinks(): () => void {
  getLaunchUrl()
    .then(handleUrl)
    .catch(() => {});
  const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
  const appState = AppState.addEventListener('change', state => state === 'active' && deliver());
  return () => {
    sub.remove();
    appState.remove();
  };
}

/** O link que abre o app (keycon://products, keycon://share...). */
export function appLinkUrl(request: AppLinkRequest): string {
  const name = request.tab === 'files' ? 'locker' : request.tab ?? request.action?.type ?? 'open';
  return `keycon://${name}`;
}
