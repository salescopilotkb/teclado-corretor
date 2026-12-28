/**
 * O login do Muse (OAuth 2.1 com PKCE). A pessoa entra com a conta KEYCON, mas o Muse
 * recebe uma chave que só abre ESTE conector: não serve no resto do Supabase. Por isso
 * o que a pessoa permitiu vale de verdade, e o app não muda em nada.
 *
 * Provado com o Muse em 27/12/2026: ele se cadastra sozinho, volta por agent.meta.ai e
 * só pede uma permissão quando há várias (daí o escopo único; quem escolhe é a pessoa).
 */
import { aleatorio, assinar, base64url, certo, json, mesmos, resumo, sha256 } from './base.ts';
import type { Ambiente, Dado } from './base.ts';

export const ESCOPO = 'keycon';
/** Só o Muse: o endereço exato de volta. */
export const VOLTAS = ['https://agent.meta.ai/api/hatch/oauth/callback', 'https://muse.ai/api/hatch/oauth/callback'];
const METODOS = { n: 'none', p: 'client_secret_post', b: 'client_secret_basic' } as const;
const ACESSO_S = 60 * 60;
const RENOVACAO_MS = 60 * 864e5;
const CODIGO_MS = 5 * 60_000;
/** Resposta perdida no caminho: o Muse pode repetir a renovação e recebe as mesmas chaves. */
const REPETE_MS = 60_000;
/** Conexões por pessoa (ela pode ter mais de um Muse); a mais antiga sai. */
const MAX_CONEXOES = 5;

export interface Conexao { id: string; user_id: string; pode_gravar: boolean; ver_clientes: boolean; fuso: string }

const daqui = (ms: number) => new Date(Date.now() + ms).toISOString();
const passou = (quando: string | null) => !quando || Date.parse(quando) <= Date.now();
const falha = (error: string, texto: string, status = 400) => json({ error, error_description: texto }, status);
export const recursoDe = (a: Ambiente) => `${a.endereco}/mcp`;
const recursoCerto = (a: Ambiente, r: unknown) => !r || String(r).replace(/\/$/, '') === recursoDe(a);

/** O plano que vale para a pessoa (no afiliado, o da empresa), pela mesma regra do app. */
export async function planoDe(a: Ambiente, uid: string): Promise<Dado> {
  const plano = certo<Dado | null>(await a.banco.rpc('muse_plano', { uid }));
  if (!plano) throw new Error('plano não encontrado');
  return plano;
}

/** Onde o Muse faz o login. Com MUSE_SITE, é o site (que publica este mesmo texto em /.well-known). */
export const emissor = (a: Ambiente) => a.site || a.endereco;
export function descricaoDoLogin(a: Ambiente) {
  const metodos = Object.values(METODOS);
  return {
    issuer: emissor(a), authorization_endpoint: a.site ? `${a.site}/conectar-muse/` : `${a.endereco}/autorizar`,
    token_endpoint: `${a.endereco}/token`, registration_endpoint: `${a.endereco}/register`, revocation_endpoint: `${a.endereco}/revoke`,
    scopes_supported: [ESCOPO], response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: metodos, revocation_endpoint_auth_methods_supported: metodos, code_challenge_methods_supported: ['S256'],
    service_documentation: 'https://keyconapp.com',
    // O endereço openid-configuration exige estes três; não emitimos id_token, então não há chave
    jwks_uri: `${a.endereco}/jwks`, subject_types_supported: ['public'], id_token_signing_alg_values_supported: ['RS256'],
  };
}
/** O que a pessoa lê quando o Muse abre o login e não há convite valendo. */
const semConvite = () => new Response('KEYCON\n\nPT: Abra o app KEYCON, toque em Conectar com o Muse e cole a frase nova no Muse.\n\nEN: Open the KEYCON app, tap Connect with Muse and paste the new sentence into Muse.\n\nES: Abre la app KEYCON, toca Conectar con Muse y pega la frase nueva en Muse.\n', { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } });

// ── Cadastro automático ── Não grava nada: o número do aplicativo já vem assinado.
/**
 * O app do Muse para Android não se cadastra sozinho: pergunta o "ID do cliente", e a pessoa
 * digita este. É público e não abre nada sem o convite e o PKCE, igual ao cadastro sem segredo.
 */
const ID_CURTO = 'keycon';
async function clienteCerto(a: Ambiente, id: string): Promise<(typeof METODOS)[keyof typeof METODOS] | null> {
  if (id === ID_CURTO) return METODOS.n;
  const m = /^muse_([npb])_([\w-]{22})_([\w-]{43})$/.exec(id);
  if (!m || !mesmos(m[3], await assinar(a.segredo, `cliente:${m[1]}:${m[2]}`))) return null;
  return METODOS[m[1] as keyof typeof METODOS];
}
/** Digitado no celular: "Keycon " também vale. */
const idDigitado = (id: string | null) => (id?.trim().toLowerCase() === ID_CURTO ? ID_CURTO : id ?? '');
const segredoDo = (a: Ambiente, id: string) => assinar(a.segredo, `segredo:${id}`);

export async function cadastrar(a: Ambiente, req: Request): Promise<Response> {
  const c = (await req.json().catch(() => null)) as Dado | null;
  const voltas = c?.redirect_uris;
  if (!Array.isArray(voltas) || !voltas.length || !voltas.every(v => VOLTAS.includes(v))) return falha('invalid_redirect_uri', 'Só o Muse pode se conectar aqui');
  const metodo = c!.token_endpoint_auth_method ?? 'client_secret_basic';
  const letra = Object.entries(METODOS).find(([, m]) => m === metodo)?.[0];
  if (!letra) return falha('invalid_client_metadata', 'Forma de autenticação não aceita');
  const sorte = base64url(aleatorio(16));
  const id = `muse_${letra}_${sorte}_${await assinar(a.segredo, `cliente:${letra}:${sorte}`)}`;
  return json({
    client_id: id, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: 'Muse', redirect_uris: voltas, token_endpoint_auth_method: metodo,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: ESCOPO,
    ...(letra !== 'n' && { client_secret: await segredoDo(a, id), client_secret_expires_at: 0 }),
  }, 201);
}

// ── A tela Permitir ──
/** O pedido que o Muse abriu está certo? Devolve o que está errado, ou null. */
export async function pedidoErrado(a: Ambiente, p: Dado): Promise<string | null> {
  if (!(await clienteCerto(a, String(p.client_id ?? '')))) return 'aplicativo';
  if (!VOLTAS.includes(p.redirect_uri)) return 'volta';
  if (p.response_type !== 'code' || p.code_challenge_method !== 'S256' || !/^[\w-]{43}$/.test(String(p.code_challenge ?? ''))) return 'pedido';
  if (p.scope && !String(p.scope).split(' ').includes(ESCOPO)) return 'permissao';
  if (!recursoCerto(a, p.resource)) return 'recurso';
  if (p.state !== undefined && String(p.state).length > 2000) return 'pedido';
  return null;
}
function fusoCerto(f: unknown): string {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: String(f || 'x') }).resolvedOptions().timeZone;
  } catch {
    return 'America/New_York';
  }
}
export function voltaCom(p: Dado, resposta: Record<string, string>): string {
  const u = new URL(p.redirect_uri);
  for (const [k, v] of Object.entries(resposta)) u.searchParams.set(k, v);
  if (p.state !== undefined) u.searchParams.set('state', String(p.state));
  return u.href;
}
/** A pessoa, já logada no KEYCON, tocou em Permitir: devolve o endereço de volta com o código. */
export async function permitir(a: Ambiente, uid: string, p: Dado, escolha: Dado): Promise<string> {
  const codigo = base64url(aleatorio(32));
  certo(await a.banco.from('muse_conexoes').delete().eq('user_id', uid).eq('codigo_usado', false));
  certo(await a.banco.from('muse_conexoes').insert({
    user_id: uid, cliente: p.client_id, pode_gravar: escolha.gravar === true, ver_clientes: escolha.clientes === true, fuso: fusoCerto(escolha.fuso),
    codigo: await resumo(codigo), codigo_ate: daqui(CODIGO_MS), desafio: p.code_challenge, destino: p.redirect_uri,
  }));
  return voltaCom(p, { code: codigo });
}

// ── O convite ── No iPhone, o Muse faz o login numa janela dele: sair para o KEYCON no meio
// perde a volta. Por isso a pessoa permite ANTES, no app, e o endereço que ela cola no Muse
// (/c/<convite>/mcp) já leva a permissão: vale 15 minutos e uma conexão só.
const CONVITE_MS = 15 * 60_000;
/** Guardado com prefixo: nunca se confunde com o resumo de um código ou de uma chave. */
const marcaDoConvite = async (convite: string) => `convite:${await resumo(convite)}`;

/** A pessoa, logada no app, tocou em Permitir: devolve o endereço que ela cola no Muse. */
export async function convidar(a: Ambiente, uid: string, escolha: Dado): Promise<string> {
  const convite = base64url(aleatorio(16)), marca = await marcaDoConvite(convite);
  certo(await a.banco.from('muse_conexoes').delete().eq('user_id', uid).eq('codigo_usado', false));
  certo(await a.banco.from('muse_conexoes').insert({
    user_id: uid, cliente: 'convite', pode_gravar: escolha.gravar === true, ver_clientes: escolha.clientes === true, fuso: fusoCerto(escolha.fuso),
    codigo: marca, codigo_ate: daqui(CONVITE_MS), desafio: 'convite', destino: 'convite', renovacao_antes: marca,
  }));
  return `${a.endereco}/c/${convite}/mcp`;
}
/**
 * No Android, o app do Muse abre o login no navegador, e uma volta https comum fica presa lá, onde
 * a pessoa não entrou no Muse. Neste formato o navegador devolve ao app; sem o app, segue na página.
 */
function paraOApp(req: Request, volta: string): string {
  if (!/Android/i.test(req.headers.get('User-Agent') ?? '')) return volta;
  return `${volta.replace('https:', 'intent:')}#Intent;scheme=https;package=com.facebook.aura;S.browser_fallback_url=${encodeURIComponent(volta)};end`;
}
/** O Muse abriu o login. Com o convite valendo, volta na hora com o código; se a pessoa cancelar, pode tentar de novo. */
export async function autorizar(a: Ambiente, req: Request, convite: string): Promise<Response> {
  const p = Object.fromEntries(new URL(req.url).searchParams) as Dado;
  p.client_id = idDigitado(p.client_id);
  if (!convite || (await pedidoErrado(a, p))) return semConvite();
  const codigo = base64url(aleatorio(32));
  const aceito = certo<Dado[]>(await a.banco.from('muse_conexoes')
    .update({ cliente: p.client_id, codigo: await resumo(codigo), codigo_ate: daqui(CODIGO_MS), desafio: p.code_challenge, destino: p.redirect_uri })
    .eq('renovacao_antes', await marcaDoConvite(convite)).eq('codigo_usado', false).gt('criada_em', daqui(-CONVITE_MS)).select('id'));
  if (!aceito.length) return semConvite();
  return new Response(null, { status: 302, headers: { Location: paraOApp(req, voltaCom(p, { code: codigo })), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}

// ── As chaves ──
/** As novas chaves saem da anterior: se o Muse repetir o pedido, recebe as mesmas. */
async function chaves(a: Ambiente, anterior: string) {
  const [acesso, renovacao] = await Promise.all([assinar(a.segredo, `acesso:${anterior}`), assinar(a.segredo, `renovacao:${anterior}`)]);
  return {
    linha: { acesso: await resumo(acesso), acesso_ate: daqui(ACESSO_S * 1000), renovacao: await resumo(renovacao), renovacao_ate: daqui(RENOVACAO_MS) },
    resposta: { access_token: acesso, token_type: 'Bearer', expires_in: ACESSO_S, refresh_token: renovacao, scope: ESCOPO },
  };
}
const apagar = async (a: Ambiente, id: string) => certo(await a.banco.from('muse_conexoes').delete().eq('id', id));

async function trocarCodigo(a: Ambiente, cliente: string, f: URLSearchParams): Promise<Response> {
  const codigo = f.get('code') ?? '';
  const c = certo<Dado | null>(await a.banco.from('muse_conexoes').select('*').eq('codigo', await resumo(codigo)).maybeSingle());
  const invalido = falha('invalid_grant', 'Código inválido ou vencido');
  if (!c || c.cliente !== cliente) return invalido;
  // Código usado duas vezes é sinal de cópia: a conexão cai
  if (c.codigo_usado) {
    await apagar(a, c.id);
    return invalido;
  }
  if (passou(c.codigo_ate) || (f.has('redirect_uri') && f.get('redirect_uri') !== c.destino)) return invalido;
  if (!mesmos(base64url(await sha256(f.get('code_verifier') ?? '')), c.desafio)) return invalido;
  const { linha, resposta } = await chaves(a, codigo);
  const ligou = certo<Dado[]>(await a.banco.from('muse_conexoes').update({ ...linha, codigo_usado: true, trocada_em: daqui(0) }).eq('id', c.id).eq('codigo_usado', false).select('id'));
  if (!ligou.length) {
    await apagar(a, c.id);
    return invalido;
  }
  const todas = certo<Dado[]>(await a.banco.from('muse_conexoes').select('id').eq('user_id', c.user_id).eq('codigo_usado', true).order('criada_em', { ascending: false }));
  for (const velha of todas.slice(MAX_CONEXOES)) await apagar(a, velha.id);
  return json(resposta);
}

async function renovar(a: Ambiente, cliente: string, f: URLSearchParams): Promise<Response> {
  const antiga = f.get('refresh_token') ?? '';
  const marca = await resumo(antiga);
  const invalido = falha('invalid_grant', 'Conecte de novo pelo KEYCON');
  const { linha, resposta } = await chaves(a, antiga);
  const trocou = certo<Dado[]>(await a.banco.from('muse_conexoes')
    .update({ ...linha, renovacao_antes: marca, trocada_em: daqui(0) })
    .eq('renovacao', marca).eq('cliente', cliente).gt('renovacao_ate', daqui(0)).select('id'));
  if (trocou.length) return json(resposta);
  const c = certo<Dado | null>(await a.banco.from('muse_conexoes').select('*').eq('renovacao_antes', marca).maybeSingle());
  if (!c || c.cliente !== cliente) return invalido;
  if (Date.now() - Date.parse(c.trocada_em) < REPETE_MS) return json(resposta);
  await apagar(a, c.id);
  return invalido;
}

/** Quem está pedindo é o aplicativo que se cadastrou? */
async function autenticado(a: Ambiente, req: Request, f: URLSearchParams): Promise<string | null> {
  let id = idDigitado(f.get('client_id')), senha = f.get('client_secret') ?? '';
  const basico = /^Basic (.+)$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (basico) {
    try {
      const [i, ...s] = atob(basico).split(':');
      id = idDigitado(decodeURIComponent(i));
      senha = decodeURIComponent(s.join(':'));
    } catch {
      return null;
    }
  }
  const metodo = await clienteCerto(a, id);
  if (!metodo) return null;
  return metodo === 'none' || mesmos(senha, await segredoDo(a, id)) ? id : null;
}

export async function token(a: Ambiente, req: Request): Promise<Response> {
  const f = new URLSearchParams(await req.text());
  const cliente = await autenticado(a, req, f);
  if (!cliente) return falha('invalid_client', 'Aplicativo desconhecido', 401);
  if (!recursoCerto(a, f.get('resource'))) return falha('invalid_target', 'Este login vale só para o conector do KEYCON');
  if (f.get('grant_type') === 'authorization_code') return trocarCodigo(a, cliente, f);
  if (f.get('grant_type') === 'refresh_token') return renovar(a, cliente, f);
  return falha('unsupported_grant_type', 'Pedido não aceito');
}

export async function revogar(a: Ambiente, req: Request): Promise<Response> {
  const f = new URLSearchParams(await req.text());
  const cliente = await autenticado(a, req, f);
  if (!cliente) return falha('invalid_client', 'Aplicativo desconhecido', 401);
  const marca = await resumo(f.get('token') ?? '');
  for (const coluna of ['acesso', 'renovacao']) certo(await a.banco.from('muse_conexoes').delete().eq(coluna, marca).eq('cliente', cliente));
  return json({});
}

/** A conexão dona desta chave (null = vencida, desligada ou inventada). */
export async function conexaoDe(a: Ambiente, req: Request): Promise<Conexao | null> {
  const chave = /^Bearer ([\w-]{43})$/i.exec(req.headers.get('Authorization') ?? '')?.[1];
  if (!chave) return null;
  const c = certo<Dado | null>(await a.banco.from('muse_conexoes').select('id, user_id, pode_gravar, ver_clientes, fuso, acesso_ate, usada_em').eq('acesso', await resumo(chave)).maybeSingle());
  if (!c || passou(c.acesso_ate)) return null;
  if (!c.usada_em || Date.now() - Date.parse(c.usada_em) > 60_000) certo(await a.banco.from('muse_conexoes').update({ usada_em: daqui(0) }).eq('id', c.id));
  return c as Conexao;
}

// ── O que o app KEYCON e a tela usam ──
export async function situacao(a: Ambiente, uid: string) {
  const c = certo<Dado[]>(await a.banco.from('muse_conexoes').select('pode_gravar, ver_clientes, criada_em, usada_em').eq('user_id', uid).eq('codigo_usado', true).gt('renovacao_ate', daqui(0)).order('criada_em', { ascending: false }));
  return { conectado: c.length > 0, conexoes: c.map(x => ({ cria_itens: x.pode_gravar, ve_clientes: x.ver_clientes, desde: x.criada_em, usada_em: x.usada_em })) };
}
export const desconectar = async (a: Ambiente, uid: string) => certo(await a.banco.from('muse_conexoes').delete().eq('user_id', uid));
