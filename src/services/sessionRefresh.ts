/**
 * Renovação do login quando DOIS processos usam a mesma sessão.
 *
 * No iPhone, o app e o teclado são processos separados que leem e gravam a mesma
 * sessão (App Group). Cada renovação troca o refresh token, e o Supabase cancela a
 * sessão inteira quando recebe um token que já foi trocado há tempo. Isso acontecia
 * quando o iPhone pausava o teclado no meio da renovação: ele acordava depois e
 * gravava a resposta velha por cima da sessão nova do app (ou a apagava).
 *
 * Aqui, o pedido de renovação sempre confere o que está gravado, antes e depois:
 *  • antes: o outro processo já renovou? Usa a sessão dele, sem ir ao servidor;
 *  • depois: mudou enquanto esperava? Fica a que está gravada, não a resposta velha.
 *
 * Sem dependência do React Native, para dar para testar no Node
 * (scripts/test_session_refresh.ts).
 */
export interface StoredSession {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
}

type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/** Mesma margem do auth-js (3 voltas de 30 s): antes disso a sessão ainda serve. */
const MARGIN_MS = 90_000;

function parse(raw: string | null): StoredSession | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredSession;
    return s?.access_token && s.refresh_token ? s : null;
  } catch {
    return null;
  }
}

const isFresh = (s: StoredSession) => !!s.expires_at && s.expires_at * 1000 - Date.now() >= MARGIN_MS;

const reply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** `readRaw` devolve a sessão gravada agora, como texto (null = sem login). */
export function sharedSessionFetch(readRaw: () => string | null, baseFetch: FetchLike): FetchLike {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes('/auth/v1/token?grant_type=refresh_token') || typeof init?.body !== 'string') return baseFetch(input, init);

    let sent: string | undefined;
    try {
      sent = (JSON.parse(init.body) as { refresh_token?: string }).refresh_token;
    } catch {
      // corpo inesperado: segue como veio
    }
    if (!sent) return baseFetch(input, init);

    const before = parse(readRaw());
    let request = init;
    if (before && before.refresh_token !== sent) {
      if (isFresh(before)) return reply(before, 200);
      // O outro processo renovou, mas também já venceu: renova a partir da mais nova
      sent = before.refresh_token;
      request = { ...init, body: JSON.stringify({ refresh_token: sent }) };
    }

    const res = await baseFetch(input, request);
    if (!before) return res;
    const after = parse(readRaw());
    // Saiu da conta enquanto renovava: a resposta não pode trazer o login de volta
    if (!after) return reply({ code: 'refresh_token_not_found', message: 'Signed out while refreshing' }, 400);
    return after.refresh_token === sent ? res : reply(after, 200);
  };
}
