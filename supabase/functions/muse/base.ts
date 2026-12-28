/** O que as partes da função muse dividem. Sem nada do Deno: os testes rodam os mesmos arquivos. */
import type { R2 } from '../_shared/r2.ts';

/** Erro que pode ser contado à pessoa. */
export class Aviso extends Error {}

/** Cliente do Supabase com a chave service_role (a consulta é sempre filtrada pela conta). */
// deno-lint-ignore no-explicit-any
export type Banco = any;
// deno-lint-ignore no-explicit-any
export type Dado = Record<string, any>;

export interface Ambiente {
  banco: Banco;
  r2: R2;
  /** De quem é este login do KEYCON (null = login inválido). */
  usuarioDe(token: string): Promise<{ id: string; email: string } | null>;
  /** Segredo só do servidor (MUSE_SECRET). */
  segredo: string;
  /** https://<projeto>.supabase.co/functions/v1/muse */
  endereco: string;
  /** Endereço do login: https://keyconapp.com. Vazio = só com o convite feito no app. */
  site: string;
  supabaseUrl: string;
}

const texto = new TextEncoder();
const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
export const base64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const aleatorio = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const aleatorioHex = (n: number) => hex(aleatorio(n));
export const sha256 = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', texto.encode(s)));
export const resumo = async (s: string) => hex(await sha256(s));
export async function assinar(segredo: string, s: string): Promise<string> {
  const chave = await crypto.subtle.importKey('raw', texto.encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return base64url(new Uint8Array(await crypto.subtle.sign('HMAC', chave, texto.encode(s))));
}
/** Compara sem revelar, pelo tempo, onde está a diferença. */
export function mesmos(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
/** Resposta do banco ou erro: nunca segue como se tivesse gravado. */
export function certo<T>(r: { data: T; error: { message: string } | null }): T {
  if (r.error) throw new Error(`banco: ${r.error.message}`);
  return r.data;
}

export const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, mcp-protocol-version', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
export const json = (corpo: unknown, status = 200, mais: Record<string, string> = {}) =>
  new Response(JSON.stringify(corpo), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...mais } });
