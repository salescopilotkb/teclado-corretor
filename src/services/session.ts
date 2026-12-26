/** O login ainda vale? Uma resposta só para envios de arquivo e para as telas. */
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type SessionState = { state: 'ok'; session: Session } | { state: 'offline' } | { state: 'lost' };

const lostListeners = new Set<() => void>();

/** Avisa quando o servidor não aceita mais o login deste aparelho (não quando a pessoa sai). */
export function onSessionLost(cb: () => void): () => void {
  lostListeners.add(cb);
  return () => {
    lostListeners.delete(cb);
  };
}

export function reportSessionLost(): void {
  lostListeners.forEach(cb => cb());
}

/** Sessão pronta para usar (renova se venceu). Sem internet não é "login vencido". */
export async function readSession(): Promise<SessionState> {
  const { data, error } = await supabase.auth.getSession();
  if (data.session) return { state: 'ok', session: data.session };
  return error && isAuthRetryableFetchError(error) ? { state: 'offline' } : { state: 'lost' };
}

/** O servidor respondeu 401: pede um login novo com o que está guardado. */
export async function renewSession(): Promise<SessionState['state']> {
  const { data, error } = await supabase.auth.refreshSession();
  if (data.session) return 'ok';
  return error && isAuthRetryableFetchError(error) ? 'offline' : 'lost';
}
