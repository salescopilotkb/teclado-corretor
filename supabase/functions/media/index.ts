/**
 * Supabase Edge Function: fotos dos produtos (e capas, foto de perfil) no Cloudflare R2.
 *
 * Antes as fotos iam para o Storage do Supabase, que no plano gratuito barra arquivos
 * acima de 50 MB. Agora vão para o mesmo R2 do Locker (pasta media/), sem esse limite
 * (fica o teto de 5 GB do R2 num envio só).
 *
 *   POST (com login) { action: "upload", name, mime, size } → { key, uploadUrl, url, expiresIn }
 *        (PUT do arquivo em uploadUrl com Content-Type = mime; `url` é o link fixo da foto)
 *        413 quota_exceeded { used, limit }: o espaço do plano acabou
 *   POST (com login) { action: "confirm", key }             → { size }  (depois do PUT: grava o tamanho real)
 *   POST (com login) { action: "delete", keys: [...] }       → { deleted }  (só as da própria conta)
 *
 * As fotos contam no espaço do plano (tabela media_files, supabase/plans.sql): o envio é
 * recusado quando Locker + fotos passam do limite.
 *   GET  /functions/v1/media/<id da conta>/<arquivo>          → redireciona para a foto no R2
 *
 * O bucket do R2 é privado: o link fixo (GET, sem login) gera na hora um link assinado
 * do R2 e redireciona. O caminho tem um nome aleatório, que não dá para adivinhar.
 *
 * Publicar SEM exigir login (o GET das fotos é público; o POST confere o login aqui):
 *   supabase functions deploy media --no-verify-jwt
 * Usa os mesmos segredos do Locker: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET.
 * Autocontida (sem ../_shared) para poder ser publicada também pelo editor do painel.
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { AwsClient } from 'https://esm.sh/aws4fetch@1.0.20';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, HEAD, POST, OPTIONS',
};

const MB = 1024 * 1024;
/** Teto do R2 para um envio só. */
const MAX_FILE_BYTES = 5 * 1024 * MB;
/** Envio: o link vale 1 hora. Foto aberta: o link do R2 vale 1 dia (o redirecionamento fica 6 h no cache). */
const UPLOAD_EXPIRES = 60 * 60;
const VIEW_EXPIRES = 24 * 60 * 60;
const CACHE_SECONDS = 6 * 60 * 60;
const MAX_BATCH = 100;

/** media/<uuid da conta>/<nome aleatório>.<extensão> */
const KEY = /^media\/[0-9a-f-]{36}\/[a-z0-9-]{8,64}\.[a-z0-9]{1,5}$/;

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/aac': 'aac',
  'audio/ogg': 'ogg',
};

function r2FromEnv() {
  const accountId = Deno.env.get('R2_ACCOUNT_ID');
  const accessKeyId = Deno.env.get('R2_ACCESS_KEY_ID');
  const secretAccessKey = Deno.env.get('R2_SECRET_ACCESS_KEY');
  const bucket = Deno.env.get('R2_BUCKET');
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket) return null;
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' });
  const objectUrl = (key: string) =>
    `https://${accountId}.r2.cloudflarestorage.com/${bucket}/${key.split('/').map(encodeURIComponent).join('/')}`;
  return {
    async presign(method: 'GET' | 'PUT', key: string, expires: number, headers?: Record<string, string>) {
      const url = new URL(objectUrl(key));
      url.searchParams.set('X-Amz-Expires', String(expires));
      const signed = await client.sign(new Request(url, { method, headers }), { aws: { signQuery: true } });
      return signed.url;
    },
    remove(key: string) {
      return client.fetch(objectUrl(key), { method: 'DELETE' });
    },
    head(key: string) {
      return client.fetch(objectUrl(key), { method: 'HEAD' });
    },
  };
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}

function extensionFor(mime: string, name: string): string {
  const known = EXTENSION_BY_TYPE[mime.toLowerCase()];
  if (known) return known;
  const fromName = name.toLowerCase().match(/\.([a-z0-9]{1,5})$/)?.[1];
  return fromName ?? 'bin';
}

function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${Date.now().toString(36)}-${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const r2 = r2FromEnv();
  if (!r2) return json({ error: 'r2_not_configured' }, 503);
  const url = new URL(req.url);

  // Link fixo da foto: redireciona para o R2 (sem login)
  if (req.method === 'GET' || req.method === 'HEAD') {
    const at = url.pathname.indexOf('/media/');
    const key = at >= 0 ? `media/${decodeURIComponent(url.pathname.slice(at + '/media/'.length))}` : '';
    if (!KEY.test(key)) return new Response('Not found', { status: 404, headers: CORS });
    const signed = await r2.presign('GET', key, VIEW_EXPIRES);
    return new Response(null, {
      status: 302,
      headers: { ...CORS, Location: signed, 'Cache-Control': `public, max-age=${CACHE_SECONDS}` },
    });
  }
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Enviar e apagar: só com login
  const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') ?? '';
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const supabase = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: auth } = await supabase.auth.getUser(token);
  const userId = auth?.user?.id;
  if (!userId) return json({ error: 'unauthorized' }, 401);

  /** Grava e apaga as linhas de media_files (a pessoa só lê as dela). */
  const admin = createClient(supabaseUrl, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }

  if (body.action === 'upload') {
    const size = Number(body.size ?? 0);
    const mime = String(body.mime ?? 'application/octet-stream').slice(0, 100);
    const name = String(body.name ?? 'arquivo');
    if (!Number.isFinite(size) || size < 0) return json({ error: 'bad_size' }, 400);
    if (size > MAX_FILE_BYTES) return json({ error: 'file_too_large', max: MAX_FILE_BYTES }, 413);
    // Espaço do plano: Locker + fotos (my_plan; sem a tabela de planos, não confere)
    const { data: plan } = await supabase.rpc('my_plan');
    const p = plan as { used_bytes?: number; limits?: { limit_bytes?: number | null } } | null;
    const limit = p?.limits?.limit_bytes;
    const used = Number(p?.used_bytes ?? 0);
    if (limit !== null && limit !== undefined && used + size > Number(limit)) {
      return json({ error: 'quota_exceeded', used, limit: Number(limit) }, 413);
    }
    const file = `${randomName()}.${extensionFor(mime, name)}`;
    const key = `media/${userId}/${file}`;
    const uploadUrl = await r2.presign('PUT', key, UPLOAD_EXPIRES, { 'Content-Type': mime });
    return json({ key, uploadUrl, url: `${supabaseUrl}/functions/v1/media/${userId}/${file}`, expiresIn: UPLOAD_EXPIRES });
  }

  if (body.action === 'confirm') {
    const key = String(body.key ?? '');
    if (!KEY.test(key) || !key.startsWith(`media/${userId}/`)) return json({ error: 'bad_key' }, 400);
    const head = await r2.head(key);
    if (!head.ok) return json({ error: 'not_found' }, 404);
    const size = Number(head.headers.get('content-length') ?? 0) || 0;
    const { error } = await admin.from('media_files').upsert({ object_key: key, user_id: userId, size_bytes: size });
    if (error) return json({ error: 'db_failed' }, 500);
    return json({ size });
  }

  if (body.action === 'delete') {
    const keys = (Array.isArray(body.keys) ? body.keys : [])
      .map(k => String(k))
      .filter(k => KEY.test(k) && k.startsWith(`media/${userId}/`))
      .slice(0, MAX_BATCH);
    let deleted = 0;
    for (const key of keys) {
      const res = await r2.remove(key);
      if (res.ok || res.status === 404) deleted++;
    }
    if (keys.length) await admin.from('media_files').delete().in('object_key', keys);
    return json({ deleted });
  }

  return json({ error: 'unknown_action' }, 400);
});
