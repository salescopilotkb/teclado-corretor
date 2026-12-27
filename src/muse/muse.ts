/**
 * Muse (o agente da Meta) ligado à conta KEYCON: a pessoa pede por áudio, texto ou foto, e o
 * item aparece no app e no teclado. Tudo passa pela função "muse" do Supabase; aqui ficam só
 * o estado da ligação e os botões. Cada pessoa liga o próprio Muse à própria conta.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, NativeModules, Platform } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SUPABASE_URL } from '../config/supabase';
import { t } from '../i18n';
import { supabase } from '../services/supabase';
import { Repo, storage } from '../storage/storage';

/** O endereço com convite que a pessoa cola no Muse: só aceita o do nosso servidor. */
const INVITE_ADDRESS = new RegExp(`^${SUPABASE_URL.replace(/[.]/g, '\\.')}/functions/v1/muse/c/[\\w-]{22}/mcp$`);
/**
 * Depois que a Meta aprovar o KEYCON: o link que abre o Muse já na tela Conectar
 * (https://muse.ai/connectors/connect/...). Enquanto null, a pessoa cola uma frase.
 */
export const MUSE_CONNECT_LINK: string | null = null;
/** Abre a conversa no app do Muse (sem o app, abre o site dele). */
const MUSE_CHAT = 'https://muse.ai/chat';

export interface MuseConnection {
  cria_itens: boolean;
  ve_clientes: boolean;
  desde: string;
  usada_em: string | null;
}
export interface MuseStatus {
  conectado: boolean;
  conexoes: MuseConnection[];
}

const cacheKey = (userId: string) => `muse.status.${userId}`;

export class MuseError extends Error {
  constructor(readonly code: string, readonly status: number) {
    super(code);
  }
}

async function call<T>(action: string, extra: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke<T>('muse/conta', { body: { action, ...extra } });
  if (!error) return data as T;
  const context = (error as { context?: Response }).context;
  let code = '';
  try {
    code = String((await context?.json())?.error ?? '');
  } catch {
    // sem corpo JSON (sem internet, função não publicada)
  }
  throw new MuseError(code || 'failed', context?.status ?? 0);
}

/** O último estado visto neste aparelho: o cartão já abre certo, sem piscar. */
function cached(): MuseStatus | null {
  try {
    const raw = storage.getString(cacheKey(Repo.getUserId() ?? ''));
    return raw ? (JSON.parse(raw) as MuseStatus) : null;
  } catch {
    return null;
  }
}

const listeners = new Set<(status: MuseStatus | null) => void>();
/** null = sem o Muse (função não publicada): o cartão não aparece. */
function publish(userId: string, status: MuseStatus | null) {
  // Trocou de conta no meio do pedido: a resposta era da outra
  if (Repo.getUserId() !== userId) return;
  if (status) storage.set(cacheKey(userId), JSON.stringify(status));
  else storage.delete(cacheKey(userId));
  listeners.forEach(fn => fn(status));
}

export async function refreshMuse(): Promise<void> {
  const userId = Repo.getUserId();
  if (!userId) return;
  try {
    publish(userId, await call<MuseStatus>('status'));
  } catch (e) {
    // Sem internet, fica como estava. 404/503: o servidor ainda não tem o Muse
    if (e instanceof MuseError && (e.status === 404 || e.status === 503)) publish(userId, null);
  }
}

/** Estado da ligação; confere de novo a cada volta para o app (a pessoa conecta no Muse e volta). */
export function useMuse(): MuseStatus | null {
  const [status, setStatus] = useState<MuseStatus | null>(cached);
  useEffect(() => {
    listeners.add(setStatus);
    refreshMuse();
    const sub = AppState.addEventListener('change', state => state === 'active' && refreshMuse());
    return () => {
      listeners.delete(setStatus);
      sub.remove();
    };
  }, []);
  return status;
}

export async function disconnectMuse(): Promise<void> {
  const userId = Repo.getUserId() ?? '';
  await call('desconectar');
  publish(userId, { conectado: false, conexoes: [] });
}

/**
 * A pessoa permitiu: pega o convite (15 minutos, uma conexão), copia a frase e abre o Muse. O
 * Muse conecta sem voltar aqui: no iPhone, sair do login dele no meio perderia a conexão.
 */
export async function allowAndOpenMuse(create: boolean, clients: boolean): Promise<void> {
  const { endereco } = await call<{ endereco: string }>('convidar', {
    gravar: create,
    clientes: clients,
    fuso: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  if (!INVITE_ADDRESS.test(endereco)) throw new MuseError('bad_address', 0);
  const phrase = t('Crie um conector novo chamado KEYCON com este endereço: {address} . É um servidor MCP com login (OAuth) e não usa chave. Leia o endereço e me mostre o botão Conectar.', { address: endereco });
  // No Android a tela do Muse pergunta o ID: ele fica à vista na conversa
  Clipboard.setString(Platform.OS === 'android' ? `${phrase} ${t('Se a tela pedir o ID do cliente, é keycon.')}` : phrase);
  await openMuse();
}

export const openMuse = () => Linking.openURL(MUSE_CONNECT_LINK ?? MUSE_CHAT);

/**
 * A conversa com o Muse no WhatsApp: ele é o mesmo contato (sem telefone) para todo mundo, e este
 * é o link que o próprio WhatsApp usa para abrir a conversa de um robô da Meta. Nunca usar
 * wa.me/muse (é de outra empresa) nem pedir o link pessoal do Muse (dá controle total dele).
 */
const MUSE_CHAT_PATH = 'send/?fbid=1807055946647697';
export type WhatsApp = 'normal' | 'business';
/** iPhone: whatsapp:// abre qualquer um dos dois; estes endereços abrem um deles de propósito. */
const IOS_SCHEME: Record<WhatsApp, string> = { normal: 'whatsapp-consumer', business: 'whatsapp-smb' };
const bridge = NativeModules.KeyboardBridge as { whatsApps?: () => Promise<WhatsApp[]>; openWhatsApp?: (which: WhatsApp, url: string) => Promise<unknown> } | undefined;

/** Os WhatsApps que a pessoa tem neste celular. */
export async function installedWhatsApps(): Promise<WhatsApp[]> {
  if (bridge?.whatsApps) return bridge.whatsApps();
  const all: WhatsApp[] = ['normal', 'business'];
  const has = await Promise.all(all.map(which => Linking.canOpenURL(`${IOS_SCHEME[which]}://`).catch(() => false)));
  return all.filter((_, i) => has[i]);
}

/** Abre a conversa com o Muse no WhatsApp escolhido. */
export function openMuseChat(which: WhatsApp): Promise<unknown> {
  if (bridge?.openWhatsApp) return bridge.openWhatsApp(which, `whatsapp://${MUSE_CHAT_PATH}`);
  return Linking.openURL(`${IOS_SCHEME[which]}://${MUSE_CHAT_PATH}`);
}

/** Uma ação com "ocupado", para os botões. */
export function useBusy(): [boolean, (run: () => Promise<unknown>) => Promise<void>] {
  const [busy, setBusy] = useState(false);
  const guard = useCallback(async (run: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await run();
    } finally {
      setBusy(false);
    }
  }, []);
  return [busy, guard];
}
