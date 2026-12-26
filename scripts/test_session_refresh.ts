/**
 * Prova da renovação do login com app e teclado do iPhone (dois processos, uma sessão).
 * Usa o supabase-js de verdade contra um servidor falso com as regras do Supabase:
 * token já trocado há mais de 10 s, que não seja o anterior do atual, cancela a sessão.
 *
 * Uso: npx tsx scripts/test_session_refresh.ts
 */
import { createClient } from '@supabase/supabase-js';
import { sharedSessionFetch } from '../src/services/sessionRefresh';

const KEY = 'sb-teste-auth-token';
const user = { id: 'u1', aud: 'authenticated', email: 'teste@exemplo.com', app_metadata: {}, user_metadata: {}, created_at: '' };

/** exp em segundos a partir de agora (JWT de mentira, só para o cliente ler o prazo). */
const jwt = (n: number, exp: number) =>
  [{ alg: 'none' }, { sub: 'u1', exp: Math.floor(Date.now() / 1000) + exp, n }, {}].map(p => Buffer.from(JSON.stringify(p)).toString('base64url')).join('.');
const makeSession = (n: number, exp: number) => ({
  access_token: jwt(n, exp), refresh_token: `T${n}`, token_type: 'bearer', expires_in: exp, expires_at: Math.floor(Date.now() / 1000) + exp, user,
});

function world(fixed: boolean) {
  const disk = new Map<string, string>([[KEY, JSON.stringify(makeSession(1, -10))]]);
  const server = { current: 1, revoked: false, calls: 0, offline: false };
  const answer = (sent: string): [unknown, number] => {
    server.calls++;
    const n = Number(sent.slice(1));
    if (server.revoked) return [{ code: 'refresh_token_not_found', message: 'revoked' }, 400];
    if (n === server.current) return [makeSession(++server.current, 3600), 200];
    if (n === server.current - 1) return [makeSession(server.current, 3600), 200]; // o anterior do atual ainda serve
    server.revoked = true;
    return [{ code: 'refresh_token_already_used', message: 'already used' }, 400];
  };
  const client = (hold?: Promise<void>) => {
    const net = async (_: unknown, init?: RequestInit) => {
      if (server.offline) throw new TypeError('Network request failed');
      const [body, status] = answer(JSON.parse(String(init?.body)).refresh_token);
      await hold; // processo pausado pelo iOS com a resposta no caminho
      return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    };
    return createClient('https://teste.supabase.co', 'anon', {
      global: { fetch: (fixed ? sharedSessionFetch(() => disk.get(KEY) ?? null, net as never) : net) as typeof fetch },
      auth: {
        storageKey: KEY, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false,
        storage: { getItem: k => disk.get(k) ?? null, setItem: (k, v) => void disk.set(k, v), removeItem: k => void disk.delete(k) },
      },
    });
  };
  const expire = () => {
    const s = JSON.parse(disk.get(KEY)!);
    disk.set(KEY, JSON.stringify({ ...s, expires_at: Math.floor(Date.now() / 1000) - 10 }));
  };
  return { disk, server, client, expire };
}

/** O teclado pede a renovação e é pausado; o app renova 3 vezes; o teclado acorda com a resposta velha. */
async function pausedKeyboard(fixed: boolean) {
  const w = world(fixed);
  let wake = () => {};
  const keyboard = w.client(new Promise<void>(r => (wake = r)));
  const app = w.client();
  const pending = keyboard.auth.getSession();
  await new Promise(r => setTimeout(r, 50));
  for (let i = 0; i < 3; i++) {
    await app.auth.getSession();
    w.expire();
  }
  await app.auth.getSession();
  wake();
  await pending;
  w.expire();
  const { data } = await app.auth.getSession();
  return !!data.session && !w.server.revoked;
}

async function main() {
  const quiet = console.error;
  console.error = () => {};
  const results: [string, boolean][] = [];
  results.push(['ANTES: teclado pausado no meio derruba o login (defeito reproduzido)', !(await pausedKeyboard(false))]);
  results.push(['DEPOIS: o login continua valendo', await pausedKeyboard(true)]);

  // Saiu da conta com uma renovação no caminho: não pode voltar logado
  {
    const w = world(true);
    let wake = () => {};
    const pending = w.client(new Promise<void>(r => (wake = r))).auth.getSession();
    await new Promise(r => setTimeout(r, 50));
    w.disk.delete(KEY);
    wake();
    const { data } = await pending;
    results.push(['Sair da conta durante a renovação não religa o login', !data.session && !w.disk.has(KEY)]);
  }
  // Cancelado de verdade no servidor: continua sendo tratado como login vencido
  {
    const w = world(true);
    w.server.revoked = true;
    const { data } = await w.client().auth.getSession();
    results.push(['Login cancelado no servidor é reconhecido', !data.session && !w.disk.has(KEY)]);
  }
  // Renovação normal, um processo só
  {
    const w = world(true);
    const { data } = await w.client().auth.getSession();
    results.push(['Renovação comum funciona', data.session?.refresh_token === 'T2' && w.server.calls === 1]);
  }
  // Sem internet: não apaga o login
  {
    const w = world(true);
    w.server.offline = true;
    const { data, error } = await w.client().auth.getSession();
    results.push(['Sem internet o login fica guardado', !data.session && error?.name === 'AuthRetryableFetchError' && w.disk.has(KEY)]);
  }
  console.error = quiet;
  results.forEach(([name, ok]) => console.log(`${ok ? 'ok   ' : 'FALHA'} ${name}`));
  process.exit(results.every(r => r[1]) ? 0 : 1);
}
main();
