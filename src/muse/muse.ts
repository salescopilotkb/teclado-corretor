/**
 * Muse (o agente da Meta) ligado à conta KEYCON: a pessoa pede por áudio, texto ou foto, e o
 * item aparece no app e no teclado. Tudo passa pela função "muse" do Supabase; aqui ficam só
 * o estado da ligação e os botões. Cada pessoa liga o próprio Muse à própria conta.
 */
import { useCallback, useEffect, useState } from 'react';
import { AppState, Linking, NativeModules } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { SUPABASE_URL } from '../config/supabase';
import { t } from '../i18n';
import { supabase } from '../services/supabase';
import { Repo, storage } from '../storage/storage';

/** O endereço do KEYCON que o Muse usa. */
export const MUSE_ADDRESS = `${SUPABASE_URL}/functions/v1/muse/mcp`;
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
/** O pedido que o Muse abriu (keycon://muse?client_id=...), como veio no link. */
export type MuseRequest = Record<string, string>;

const REQUEST_FIELDS = ['client_id', 'redirect_uri', 'response_type', 'code_challenge', 'code_challenge_method', 'state', 'scope', 'resource'];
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

/** A frase que a pessoa cola no Muse enquanto o KEYCON não está na lista dele. */
export const museSentence = () => t('Crie um conector novo chamado KEYCON com este endereço: {address} . É um servidor MCP com login (OAuth) e não usa chave. Leia o endereço e me mostre o botão Conectar.', { address: MUSE_ADDRESS });

/** Abre o Muse deste celular, já na tela de conectar ou com a frase copiada. */
export async function openMuseToConnect(): Promise<void> {
  if (!MUSE_CONNECT_LINK) Clipboard.setString(museSentence());
  await Linking.openURL(MUSE_CONNECT_LINK ?? MUSE_CHAT);
}

/**
 * Abre o WhatsApp da pessoa. Não existe link público para a conversa com o Muse: ela toca nele
 * na lista. Nunca usar wa.me/muse (é de outra empresa) nem pedir o link pessoal do Muse (dá
 * controle total dele).
 */
export function openWhatsApp(): Promise<unknown> {
  // Android: com os dois WhatsApps no celular, abre o normal (o Business não tem o Muse)
  const native = NativeModules.KeyboardBridge as { openWhatsApp?: () => Promise<unknown> } | undefined;
  return native?.openWhatsApp ? native.openWhatsApp() : Linking.openURL('whatsapp://');
}

// ── Tela Permitir (o Muse abriu keycon://muse?...) ──
export function parseMuseLink(url: string | null): MuseRequest | null {
  const query = url?.match(/^keycon:\/\/muse\/?\?([^#]+)/i)?.[1];
  if (!query) return null;
  const params = new URLSearchParams(query);
  const request: MuseRequest = {};
  for (const field of REQUEST_FIELDS) {
    const value = params.get(field);
    if (value !== null) request[field] = value;
  }
  return request.client_id ? request : null;
}

/** Para onde voltar: só o endereço do Muse, mesmo que a resposta venha errada. */
const MUSE_RETURN = /^https:\/\/(agent\.meta\.ai|muse\.ai)\/api\/hatch\/oauth\/callback\?/;
async function answer(action: 'permitir' | 'recusar', pedido: MuseRequest, extra: Record<string, unknown> = {}) {
  const { volta } = await call<{ volta: string }>(action, { pedido, ...extra });
  if (!MUSE_RETURN.test(volta)) throw new MuseError('bad_return', 0);
  return volta;
}
export const checkRequest = (pedido: MuseRequest) => call('conferir', { pedido });
export const allowMuse = (pedido: MuseRequest, gravar: boolean, clientes: boolean) =>
  answer('permitir', pedido, { gravar, clientes, fuso: Intl.DateTimeFormat().resolvedOptions().timeZone });
export const refuseMuse = (pedido: MuseRequest) => answer('recusar', pedido);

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
