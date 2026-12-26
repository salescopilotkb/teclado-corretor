/**
 * Login do usuário com Supabase Auth (e-mail e senha).
 *
 * O marcador de login usado pelo teclado (Repo auth token) acompanha a sessão
 * do Supabase: é gravado ao entrar / renovar o token e apagado ao sair.
 */
import { Linking } from 'react-native';
import { getLaunchUrl } from '../native/launchUrl';
import { t } from '../i18n';
import type { Session } from '@supabase/supabase-js';
import { isSegmentId } from '../segments/segments';
import { isLang } from '../i18n';
import { isMarketId } from '../i18n/markets';
import { Repo } from '../storage/storage';
import type { SellerProfile, ThemePreference } from '../types';
import { supabase } from './supabase';
import { readSession, reportSessionLost } from './session';
import { DEMO_MODE } from '../config/demo';
import { LOCKER_WEB_URL } from '../files/files';
import { clearVideoCache } from '../native/SmartVideo';

export class AuthError extends Error {}

export interface SignUpInput extends SellerProfile {
  email: string;
  password: string;
}

/**
 * Colunas da tabela "profiles". A coluna agency (nome antigo, da época em que o
 * app era só para corretores) guarda o nome do negócio; segment guarda o ramo;
 * language e market, o idioma do usuário e onde ele vende (moeda).
 */
function toProfileRow(profile: SellerProfile) {
  return {
    name: profile.name,
    agency: profile.business,
    phone: profile.phone,
    segment: profile.segment,
    language: profile.language,
    market: profile.market,
    // Foto de perfil (supabase/locker-cover.sql); sem foto, a coluna nem vai
    ...(profile.avatarUrl !== undefined ? { avatar_url: profile.avatarUrl || null } : {}),
  };
}

/** Colunas novas que um banco antigo pode não ter (schema.sql / locker-cover.sql não rodados). */
const NEWER_COLUMNS = ['segment', 'language', 'market', 'avatar_url'] as const;

/**
 * O banco não tem a coluna `column` ("column ... does not exist" / "Could not find the
 * '...' column"). Erro de regra da coluna (ex.: profiles_avatar_url_ok) não conta.
 */
function isMissingColumn(error: { message: string; code?: string }, column: string): boolean {
  const msg = error.message ?? '';
  if (!new RegExp(`\\b${column}\\b`, 'i').test(msg)) return false;
  return error.code === '42703' || error.code === 'PGRST204' || /does not exist|could not find/i.test(msg);
}

/** Traduz as mensagens mais comuns do Supabase para o usuário. */
function friendlyMessage(raw: string): string {
  const msg = raw.toLowerCase();
  if (msg.includes('invalid login credentials')) return t('E-mail ou senha incorretos.');
  if (msg.includes('email not confirmed'))
    return t('Confirme seu e-mail pelo link que enviamos antes de entrar.');
  if (msg.includes('already registered') || msg.includes('already been registered'))
    return t('Este e-mail já tem cadastro. Use a opção Entrar.');
  if (msg.includes('password should be at least') || msg.includes('weak password'))
    return t('A senha precisa ter pelo menos 6 caracteres.');
  if (msg.includes('invalid email') || msg.includes('unable to validate email'))
    return t('Informe um e-mail válido.');
  if (msg.includes('rate limit') || msg.includes('too many') || msg.includes('security purposes'))
    return t('Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.');
  if (msg.includes('network request failed') || msg.includes('fetch'))
    return t('Sem conexão com a internet. Verifique e tente de novo.');
  // Falha do servidor de e-mail (SMTP) ao mandar o link de senha ou de confirmação
  if (msg.includes('sending') && msg.includes('email'))
    return t('Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos ou escreva para support@keyconapp.com.');
  return raw;
}

function fail(error: { message: string }): never {
  throw new AuthError(friendlyMessage(error.message));
}

function applySession(session: Session | null) {
  if (session) {
    Repo.setAuthToken(session.access_token);
    if (session.user) claimDevice(session.user.id, false);
  } else {
    Repo.clearAuth();
  }
}

/** Tira do aparelho os dados da conta, inclusive os vídeos que o iPhone deixou prontos para o teclado. */
function clearDevice() {
  Repo.clearUserData();
  clearVideoCache();
}

/**
 * Os dados do aparelho são de uma conta só. Entrou outra conta: começa do zero
 * (sem herdar produtos e atalhos de quem usou o aparelho antes).
 */
function claimDevice(userId: string, fresh: boolean) {
  const owner = Repo.getUserId();
  if (fresh || (owner && owner !== userId)) clearDevice();
  Repo.setUserId(userId);
}

export function handleAuthUrl(url: string): void {
  if (!url) return;
  const hash = url.includes('#') ? url.split('#')[1] : url.includes('?') ? url.split('?')[1] : '';
  if (!hash) return;
  const params = new URLSearchParams(hash);
  const access_token = params.get('access_token');
  const refresh_token = params.get('refresh_token');
  if (access_token && refresh_token) {
    supabase.auth.setSession({ access_token, refresh_token }).then(({ data }) => applySession(data.session));
  }
}

/** Mantém o marcador de login (lido pelo teclado) igual à sessão do Supabase. */
export function startAuthSync(): () => void {
  if (DEMO_MODE) return () => {};
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    applySession(session);
    // Caiu sem a pessoa pedir: o app avisa na hora, em vez de só falhar no próximo envio
    if (event === 'SIGNED_OUT' && !leaving) reportSessionLost();
  });
  const sub = Linking.addEventListener('url', ({ url }) => handleAuthUrl(url));
  getLaunchUrl().then(url => {
    if (url) handleAuthUrl(url);
  });
  return () => {
    data.subscription.unsubscribe();
    sub.remove();
  };
}

/**
 * Confere a sessão salva ao abrir o app. Logins antigos de demonstração
 * (antes do Supabase) não têm sessão real e são desfeitos.
 */
export async function restoreSession(): Promise<boolean> {
  if (DEMO_MODE) return Repo.isLoggedIn();
  const { data, error } = await supabase.auth.getSession();
  // Erro (ex.: sem internet para renovar o token): mantém o estado atual
  // em vez de deslogar o usuário
  if (error) return Repo.isLoggedIn();
  applySession(data.session);
  return !!data.session;
}

/** Voltou para o app: se o servidor já não aceita o login, avisa (sem internet, não mexe). */
export async function checkSession(): Promise<void> {
  if (DEMO_MODE) return;
  if ((await readSession()).state === 'lost') reportSessionLost();
}

/**
 * "Esqueci a senha": manda o link do Supabase para o e-mail. O link abre a página do
 * Locker web (locker.keyconapp.com), onde a pessoa cria a senha nova; ela vale no app.
 * Conta inexistente não dá erro (o Supabase responde "ok" do mesmo jeito): ninguém
 * descobre quais e-mails têm cadastro. Por isso, QUALQUER erro aqui é real (servidor
 * de e-mail fora, limite de envios, sem internet) e aparece para a pessoa, em vez de
 * dizer "confira seu e-mail" sem ter mandado nada.
 */
export async function requestPasswordReset(email: string): Promise<void> {
  if (DEMO_MODE) return;
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${LOCKER_WEB_URL}/?redefinir=1` });
  if (error) fail(error);
}

export async function signIn(email: string, password: string): Promise<void> {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) fail(error);
  claimDevice(data.user.id, false);
  applySession(data.session);
  await pullProfile();
}

/**
 * Cria a conta. Com a confirmação de e-mail ligada no Supabase, a sessão só
 * existe depois que o usuário clica no link: nesse caso retorna 'confirm_email'.
 */
export async function signUp(input: SignUpInput): Promise<'signed_in' | 'confirm_email'> {
  const { email, password, ...profile } = input;
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    // O gatilho handle_new_user (schema.sql) cria a linha em "profiles" com estes dados
    options: { data: toProfileRow(profile) },
  });
  if (error) fail(error);

  // Supabase devolve usuário sem identidades quando o e-mail já existe
  if (data.user && data.user.identities && data.user.identities.length === 0) {
    throw new AuthError(t('Este e-mail já tem cadastro. Use a opção Entrar.'));
  }

  // Conta nova = app limpo e zerado
  if (data.user) claimDevice(data.user.id, true);
  else clearDevice();
  Repo.setSeller(profile);
  if (!data.session) return 'confirm_email';
  applySession(data.session);
  return 'signed_in';
}

let leaving = false;

export async function signOut(): Promise<void> {
  // Demonstração: sair recomeça a página com o usuário de exemplo
  if (DEMO_MODE) {
    (globalThis as { location?: { reload(): void } }).location?.reload();
    return;
  }
  // Só este aparelho: o padrão do Supabase encerra a conta em todos, e o outro celular segue
  // parecendo logado, mas a nuvem recusa o que ele manda. Mesmo sem internet o login local é desfeito
  leaving = true;
  try {
    await supabase.auth.signOut({ scope: 'local' });
  } finally {
    leaving = false;
    Repo.clearAuth();
  }
}

/**
 * "Excluir minha conta": o servidor (função delete-account) apaga os arquivos do
 * Locker na nuvem, o cliente no RevenueCat, os dependentes (conta empresa) e o login,
 * com tudo o que é da conta no banco. Depois, apaga o que ficou neste aparelho.
 * Erro "storage_failed": nada foi apagado do login (dá para tentar de novo).
 */
export async function deleteAccount(): Promise<void> {
  if (DEMO_MODE) {
    await signOut();
    return;
  }
  const { data, error } = await supabase.functions.invoke<{ deleted?: boolean; error?: string }>('delete-account', {
    body: { confirm: 'DELETE' },
  });
  if (error || !data?.deleted) {
    let code = data?.error;
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      if (ctx && typeof ctx.json === 'function') code = ((await ctx.json()) as { error?: string }).error ?? code;
    } catch {
      // sem detalhe do servidor
    }
    throw new AuthError(
      code === 'storage_failed'
        ? t('Não foi possível apagar todos os seus arquivos agora. Sua conta não foi excluída: tente de novo em alguns minutos.')
        : t('Não foi possível excluir a conta agora. Verifique a internet e tente de novo.'),
    );
  }
  clearDevice();
  await signOut().catch(() => {});
}

/** Baixa o perfil (nome, negócio, telefone, ramo) para o app e o teclado. */
export async function pullProfile(): Promise<SellerProfile | null> {
  if (DEMO_MODE) return null;
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return null;

  // '*': funciona também em bancos que ainda não têm a coluna segment
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (error || !data) return null;

  const profile: SellerProfile = {
    name: data.name,
    business: data.agency,
    phone: data.phone,
    // Sem ramo na nuvem, mantém o escolhido neste aparelho
    segment: isSegmentId(data.segment) ? data.segment : Repo.getSegment(),
    // Sem idioma/mercado na nuvem, mantém os escolhidos neste aparelho
    language: isLang(data.language) ? data.language : Repo.getSeller().language,
    market: isMarketId(data.market) ? data.market : Repo.getSeller().market,
    // Foto de perfil (sem a coluna ainda: a que está no aparelho)
    // (a coluna existe: vale o que está na nuvem, inclusive "sem foto")
    avatarUrl:
      'avatar_url' in data
        ? typeof data.avatar_url === 'string' && data.avatar_url
          ? data.avatar_url
          : undefined
        : Repo.getSeller().avatarUrl,
  };
  Repo.setSeller(profile);
  return profile;
}

/** Salva o perfil na nuvem (e localmente, para o teclado). */
export async function pushProfile(profile: SellerProfile): Promise<void> {
  if (DEMO_MODE) return;
  Repo.setSeller(profile);
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) throw new AuthError(t('Sessão expirada. Entre novamente.'));

  const row = { id: userId, ...toProfileRow(profile), updated_at: new Date().toISOString() };
  // Banco sem alguma coluna nova (schema.sql / locker-cover.sql não rodados): tira SÓ a
  // que falta e tenta de novo. Antes tirava todas juntas e, faltando "market", a foto de
  // perfil (avatar_url) nunca era gravada, e o link das pastas ficava sem a foto.
  let current: Record<string, unknown> = row;
  let { error } = await supabase.from('profiles').upsert(current);
  for (let tries = 0; error && tries < NEWER_COLUMNS.length; tries++) {
    const missing = NEWER_COLUMNS.find(c => c in current && isMissingColumn(error!, c));
    if (!missing) break;
    const { [missing]: _dropped, ...rest } = current;
    current = rest;
    ({ error } = await supabase.from('profiles').upsert(current));
  }
  if (error) fail(error);
}

const isThemePreference = (v: unknown): v is ThemePreference => v === 'dark' || v === 'light' || v === 'system';

/**
 * Grava o tema no perfil: o Locker web (no navegador) segue o mesmo do app e do
 * teclado. Sem login ou banco sem a coluna (schema.sql não rodou): fica só no aparelho.
 */
export async function pushTheme(theme: ThemePreference): Promise<void> {
  if (DEMO_MODE) return;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return;
  await supabase.from('profiles').update({ theme }).eq('id', userId);
}

/** O tema guardado na conta (ao entrar num aparelho novo). null = sem tema na nuvem. */
export async function pullTheme(): Promise<ThemePreference | null> {
  if (DEMO_MODE) return null;
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  const { data: row, error } = await supabase.from('profiles').select('theme').eq('id', userId).maybeSingle();
  if (error) return null;
  const theme = (row as { theme?: string } | null)?.theme;
  return isThemePreference(theme) ? theme : null;
}

/** E-mail da conta logada (tela de Conta). */
export async function currentEmail(): Promise<string | null> {
  if (DEMO_MODE) return 'demo@keyconapp.com';
  const { data } = await supabase.auth.getSession();
  return data.session?.user.email ?? null;
}
