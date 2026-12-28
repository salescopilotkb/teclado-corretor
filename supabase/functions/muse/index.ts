/**
 * Supabase Edge Function: o conector do KEYCON para o Muse (agente da Meta).
 *
 * A pessoa permite no app KEYCON e cola no Muse um endereço com convite; com MUSE_SITE, há
 * também a página do site (keyconapp.com/conectar-muse), para quem parte do Muse. Depois pede as coisas ao Muse, por texto ou
 * áudio, e elas aparecem no app e no teclado. Não muda nenhuma função que o app já usa.
 *
 * Publicar (o login do Muse é conferido aqui dentro, por isso --no-verify-jwt):
 *   1. SQL Editor: rode supabase/muse.sql
 *   2. supabase functions deploy muse --no-verify-jwt
 *   3. Quando a página estiver no site: supabase secrets set MUSE_SITE=https://keyconapp.com
 * Usa os mesmos segredos do R2 do Locker. Sem eles responde 503.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { r2FromEnv } from '../_shared/r2.ts';
import { assinar, json } from './base.ts';
import { atender } from './muse.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const servico = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// Sem MUSE_SECRET, o segredo sai da chave que só o servidor tem: ninguém precisa copiar nem colar nada.
// Criar MUSE_SECRET depois (ou trocar a service_role) desconecta todo mundo.
const segredo = Deno.env.get('MUSE_SECRET') || (await assinar(servico, 'keycon-muse-segredo-v1'));
const site = (Deno.env.get('MUSE_SITE') ?? '').replace(/\/$/, '');
// O R2 insiste até uns 50 s quando está fora do ar; aqui o Muse recebe o aviso em no máximo 10 s
const r2Base = r2FromEnv();
const noPrazo = (pedir: (signal: AbortSignal) => Promise<Response>): Promise<Response> => {
  const signal = AbortSignal.timeout(10_000);
  // A corrida é porque o aws4fetch dorme entre as tentativas; depois do prazo, o signal não deixa sair outra
  return Promise.race([pedir(signal), new Promise<never>((_, falhou) => signal.addEventListener('abort', () => falhou(signal.reason)))]);
};
const r2 = r2Base && {
  ...r2Base,
  fetch: (chave: string, init: RequestInit) => noPrazo(signal => r2Base.fetch(chave, { ...init, signal })),
  fetchQuery: (chave: string, query: Record<string, string>, init: RequestInit) => noPrazo(signal => r2Base.fetchQuery(chave, query, { ...init, signal })),
};
const banco = createClient(url, servico, { auth: { persistSession: false, autoRefreshToken: false } });

async function usuarioDe(token: string) {
  if (!token) return null;
  const { data } = await banco.auth.getUser(token);
  return data.user ? { id: data.user.id, email: data.user.email ?? '' } : null;
}

Deno.serve(req => {
  if (!r2 || segredo.length < 32) return json({ error: 'not_configured' }, 503);
  return atender({ banco, r2, usuarioDe, segredo, endereco: `${url}/functions/v1/muse`, site, supabaseUrl: url }, req);
});
