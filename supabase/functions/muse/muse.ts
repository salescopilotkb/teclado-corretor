/** As portas da função muse. index.ts só junta isto com o Supabase e o R2. */
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { autorizar, cadastrar, conexaoDe, convidar, descricaoDoLogin, desconectar, emissor, ESCOPO, pedidoErrado, permitir, recursoDe, revogar, situacao, token, voltaCom } from './acesso.ts';
import { CORS, json } from './base.ts';
import type { Ambiente, Dado } from './base.ts';
import { criarFerramentas } from './ferramentas.ts';
import { ICONE_96 } from './icone.ts';

const MAX_CORPO = 2 * 1024 * 1024;

export async function atender(a: Ambiente, req: Request): Promise<Response> {
  try {
    return await rota(a, req);
  } catch (e) {
    console.error('muse', e instanceof Error ? e.message : 'erro');
    return json({ error: 'server_error' }, 500);
  }
}

async function rota(a: Ambiente, req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  let caminho = new URL(req.url).pathname.replace(/^(\/functions\/v1)?\/muse(?=\/|$)/, '');
  // Endereço com convite: o login inteiro acontece dentro dele, sem o site
  const [, convite = '', resto] = /^\/c\/([\w-]{22})(\/.*)$/.exec(caminho) ?? [];
  if (convite) {
    a = { ...a, endereco: `${a.endereco}/c/${convite}`, site: '' };
    caminho = resto;
  }
  if (req.method === 'GET' && caminho.startsWith('/.well-known/oauth-protected-resource'))
    return json({ resource: recursoDe(a), authorization_servers: [emissor(a)], scopes_supported: [ESCOPO], bearer_methods_supported: ['header'], resource_name: 'KEYCON' });
  if (req.method === 'GET' && ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration'].includes(caminho)) return json(descricaoDoLogin(a));
  if (req.method === 'GET' && caminho === '/icone-96.png') return new Response(Uint8Array.from(atob(ICONE_96), c => c.charCodeAt(0)), { headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' } });
  if (req.method === 'GET' && caminho === '/jwks') return json({ keys: [] });
  if (req.method === 'GET' && caminho === '/autorizar' && !a.site) return autorizar(a, req, convite);
  if (Number(req.headers.get('Content-Length') ?? 0) > MAX_CORPO) return json({ error: 'too_large' }, 413);
  if (caminho === '/mcp') return ferramentas(a, req);
  if (req.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (caminho === '/register') return cadastrar(a, req);
  if (caminho === '/token') return token(a, req);
  if (caminho === '/revoke') return revogar(a, req);
  if (caminho === '/conta') return daPessoa(a, req);
  return json({ error: 'not_found' }, 404);
}

async function ferramentas(a: Ambiente, req: Request): Promise<Response> {
  const conexao = await conexaoDe(a, req);
  if (!conexao) return json({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': `Bearer error="invalid_token", scope="${ESCOPO}", resource_metadata="${a.endereco}/.well-known/oauth-protected-resource"` });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  const servidor = await criarFerramentas(a, conexao);
  const transporte = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await servidor.connect(transporte);
  try {
    return await transporte.handleRequest(req);
  } finally {
    await servidor.close();
  }
}

/**
 * A tela Permitir e o app KEYCON (com o login da própria pessoa):
 *   { action: "conferir", pedido }           → o pedido do Muse está certo? (sem login)
 *   { action: "convidar", gravar, clientes, fuso } → { endereco }  (a pessoa cola no Muse)
 *   { action: "status" }                      → { conectado, conexoes }
 *   { action: "permitir", pedido, gravar, clientes, fuso } → { volta }  (abrir esse endereço)
 *   { action: "recusar", pedido }             → { volta }
 *   { action: "desconectar" }                 → { conectado: false }
 */
async function daPessoa(a: Ambiente, req: Request): Promise<Response> {
  const b = (await req.json().catch(() => null)) as Dado | null;
  if (!b) return json({ error: 'bad_request' }, 400);
  const pedido: Dado = b.pedido && typeof b.pedido === 'object' ? b.pedido : {};
  if (['conferir', 'permitir', 'recusar'].includes(b.action)) {
    const errado = await pedidoErrado(a, pedido);
    if (errado) return json({ error: 'bad_authorization', motivo: errado }, 400);
    if (b.action === 'conferir') return json({ certo: true });
    if (b.action === 'recusar') return json({ volta: voltaCom(pedido, { error: 'access_denied' }) });
  }
  const pessoa = await a.usuarioDe(req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '');
  if (!pessoa) return json({ error: 'unauthorized' }, 401);
  if (b.action === 'status') return json(await situacao(a, pessoa.id));
  if (b.action === 'desconectar') {
    await desconectar(a, pessoa.id);
    return json({ conectado: false });
  }
  // Qualquer conta conecta (principal, afiliado ou grátis): o que o plano não tem é recusado no uso
  if (b.action === 'convidar') return json({ endereco: await convidar(a, pessoa.id, b) });
  if (b.action === 'permitir') return json({ volta: await permitir(a, pessoa.id, pedido, b) });
  return json({ error: 'unknown_action' }, 400);
}
