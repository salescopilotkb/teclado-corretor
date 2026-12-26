/**
 * Cliente Supabase compartilhado por app e teclado.
 *
 * A sessão de login é salva no MMKV — o mesmo armazenamento que o teclado lê.
 * Entrar no app já deixa o teclado logado. No Android os dois rodam no mesmo
 * processo; no iPhone são dois processos com a mesma sessão, e a renovação
 * passa por sharedSessionFetch para um não derrubar o login do outro.
 */
import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/supabase';
import { storage } from '../storage/storage';
import { sharedSessionFetch } from './sessionRefresh';

const mmkvAuthStorage = {
  getItem: (key: string) => storage.getString(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
};

/** Onde o supabase-js guarda a sessão (nome padrão dele: trocar deslogaria todo mundo). */
const SESSION_KEY = `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  global: { fetch: sharedSessionFetch(() => mmkvAuthStorage.getItem(SESSION_KEY), (input, init) => fetch(input, init)) },
  auth: {
    storage: mmkvAuthStorage,
    storageKey: SESSION_KEY,
    persistSession: true,
    // iPhone: só o app renova sozinho (App.tsx, com ele na tela). O teclado, que o iOS pausa a
    // qualquer momento, renova apenas quando precisa falar com a nuvem e a sessão já venceu
    autoRefreshToken: Platform.OS !== 'ios',
    // Só na web o login volta pela URL da página; no celular volta por keycon://auth-callback (handleAuthUrl)
    detectSessionInUrl: Platform.OS === 'web',
  },
});
