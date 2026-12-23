/**
 * Supabase Edge Function: os arquivos do Locker no Cloudflare R2.
 *
 * O app e o teclado nunca têm as chaves do R2: pedem aqui links temporários
 * (assinados) para enviar e baixar direto do R2, sem o arquivo passar pelo
 * Supabase. Antes de cada envio, confere o plano da conta (supabase/plans.sql,
 * my_plan): o tamanho máximo de cada tipo de arquivo, o espaço livre e quantos
 * arquivos a conta pode ter (free: 3).
 *
 * Publicar (uma vez):
 *   supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=keycon-locker
 *   supabase functions deploy locker
 *
 * Só aceita usuários logados (o Supabase confere o JWT do app: verify_jwt).
 * Sem as chaves do R2 responde 503 { error: "r2_not_configured" }: o app então
 * continua usando o bucket "media" do Supabase, como antes.
 *
 * Ações (POST, JSON):
 *   { action: "upload", name, mime, size }  → { key, uploadUrl, expiresIn }  (PUT do arquivo com Content-Type = mime)
 *   Arquivos grandes (sem limite de tamanho), em partes (multipart do R2):
 *   { action: "multipart-start", name, mime, size }   → { key, uploadId, partSize }
 *   { action: "multipart-urls", key, uploadId, parts } → { urls: { n: url }, expiresIn }  (PUT de cada parte, até 50 por vez)
 *   { action: "multipart-complete", key, uploadId }   → { ok, size }  (o servidor lista as partes e junta)
 *   { action: "multipart-abort", key, uploadId }      → { ok }
 *   { action: "sign", keys: [...] }          → { urls: { key: url }, expiresIn }  (links de download, 7 dias; também dos compartilhados com a pessoa)
 *   { action: "delete", keys: [...] }        → { deleted }
 *   { action: "copy", keys: [...] }          → { copies: { key: novaKey } }  ("Fazer uma cópia"; confere o espaço)
 *   { action: "usage" }                      → { used, limit, plan }
 *
 * Formato que não dá para colar na conversa pelo teclado do iPhone (vídeo WebM/MKV,
 * áudio Ogg/Opus/WebM/AMR, SVG...): 415 unsupported_format (a mesma regra de
 * src/files/sendable.ts; vale também para versões antigas do app).
 *
 * Erros do plano: 413 file_too_large { max } · 413 quota_exceeded { used, limit, plan }
 * · 403 plan_limit { limit: "files", max } · 403 plan_limit { limit: "dependent" } (dependente só lê)
 */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';
import { r2FromEnv } from '../_shared/r2.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

/** Sem a tabela de planos (plans.sql ainda não rodou): os limites do Basic. */
const MB = 1024 * 1024;
/**
 * Sem limite de tamanho por arquivo (decisão de 2026-12-13): conta só o espaço do plano.
 * Um envio só (PUT) vai até 5 GB no Cloudflare R2; acima disso o app manda em partes
 * (multipart: até 10.000 partes). O plano ainda pode ter um limite por tipo
 * (max_*_bytes em plans.sql; null = sem limite).
 */
const SINGLE_PUT_MAX = 5 * 1024 * MB;
/** Tamanho das partes: 32 MB, ou maior para caber em 9.000 partes (o R2 aceita 10.000). */
const MIN_PART = 32 * MB;
const MAX_PARTS = 9000;
/** Link de cada parte: 6 horas (vídeos enormes em internet de celular). */
const PART_EXPIRES = 6 * 60 * 60;
const UPLOAD_ID = /^[A-Za-z0-9._~+/=-]{8,1024}$/;
const FALLBACK: Plan = {
  plan: 'basic',
  used: 0,
  files: 0,
  limit: 5 * 1024 * MB,
  maxFiles: null,
  dependent: false,
  max: { image: Infinity, video: Infinity, other: Infinity },
};
/** Envio: o link vale 1 hora (arquivos grandes em internet de celular). Download: 7 dias (o app guarda e renova antes de vencer). */
const UPLOAD_EXPIRES = 60 * 60;
const DOWNLOAD_EXPIRES = 7 * 24 * 60 * 60;
const MAX_BATCH = 100;

const EXTENSION_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/3gpp': '3gp',
  'video/webm': 'webm',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'application/pdf': 'pdf',
};

/** Mesma regra de src/files/sendable.ts: só formatos que dão para colar na conversa. */
const VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/x-m4v', 'video/3gpp', 'video/3gpp2']);
const AUDIO_MIME = new Set(['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'audio/x-aac', 'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave']);
const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'gif', 'heic', 'heif', 'webp', 'avif', 'bmp', 'tif', 'tiff']);
const VIDEO_EXT = new Set(['mp4', 'mov', 'm4v', '3gp', '3g2']);
const AUDIO_EXT = new Set(['m4a', 'aac', 'mp3', 'wav']);
const DOC_EXT = new Set(['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'txt', 'csv', 'rtf', 'pages', 'numbers', 'key', 'odt', 'ods', 'odp']);
const DOC_MIME = /^(application\/pdf|text\/(plain|csv|rtf)|application\/(msword|rtf|vnd\.ms-|vnd\.openxmlformats-officedocument\.|vnd\.oasis\.opendocument\.|vnd\.apple\.))/;

function sendable(mimeIn: string, name: string): boolean {
  const m = mimeIn.toLowerCase().split(';')[0].trim();
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  const generic = !m || m === 'application/octet-stream' || m === 'binary/octet-stream';
  if (!generic && m.startsWith('image/')) return m !== 'image/svg+xml' && ext !== 'svg';
  if (!generic && m.startsWith('video/')) return VIDEO_MIME.has(m);
  if (!generic && m.startsWith('audio/')) return AUDIO_MIME.has(m);
  if (!generic) return DOC_MIME.test(m) || DOC_EXT.has(ext);
  return IMAGE_EXT.has(ext) || VIDEO_EXT.has(ext) || AUDIO_EXT.has(ext) || DOC_EXT.has(ext);
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const r2 = r2FromEnv();
  if (!r2) return json({ error: 'r2_not_configured' }, 503);

  // Cliente com o login da própria pessoa: as regras (RLS) valem também aqui
  const authorization = req.headers.get('Authorization') ?? '';
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false },
  });
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return json({ error: 'unauthorized' }, 401);

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) ?? {};
  } catch {
    return json({ error: 'bad_request' }, 400);
  }

  const presign = r2.presign;
  /** Só mexe nos arquivos da própria pessoa: o caminho começa com o id dela. */
  const ownKeys = (value: unknown) =>
    (Array.isArray(value) ? value : [])
      .filter((k): k is string => typeof k === 'string' && k.startsWith(`${userId}/`) && !k.includes('..'))
      .slice(0, MAX_BATCH);

  const action = String(body.action ?? '');

  if (action === 'usage') {
    const usage = await usageOf(supabase);
    return usage ? json(usage) : json({ error: 'locker_not_installed' }, 409);
  }

  /**
   * Funcionário (dependente): os arquivos dele ficam no Locker da EMPRESA, numa pasta só
   * dele no armazenamento (<empresa>/m-<funcionário>/...). null = não é funcionário, ou a
   * empresa está bloqueada (supabase/locker-members.sql).
   */
  let memberPrefix: string | null | undefined;
  const prefixOfMember = async (): Promise<string | null> => {
    if (memberPrefix !== undefined) return memberPrefix;
    const { data } = await supabase.rpc('locker_company_for_me');
    memberPrefix = typeof data === 'string' && data ? `${data}/m-${userId}/` : null;
    return memberPrefix;
  };
  /** Onde o arquivo novo vai: na pasta da pessoa ou, no funcionário, na dele dentro da empresa. */
  const newKeyPrefix = async (plan: Plan) => (plan.dependent ? await prefixOfMember() : `${userId}/`);

  /** Cabe no plano? (null = cabe; senão a resposta de erro pronta) */
  const refuse = (plan: Plan, bytes: number, count: number): Response | null => {
    // Funcionário: o espaço e o número de arquivos são os da empresa (contados no banco)
    if (plan.dependent) return null;
    if (plan.limit !== null && plan.used + bytes > plan.limit) {
      return json({ error: 'quota_exceeded', used: plan.used, limit: plan.limit, plan: plan.plan }, 413);
    }
    if (plan.maxFiles !== null && plan.files + count > plan.maxFiles) {
      return json({ error: 'plan_limit', limit: 'files', max: plan.maxFiles, plan: plan.plan }, 403);
    }
    return null;
  };

  if (action === 'upload') {
    const size = Number(body.size ?? 0);
    const mime = String(body.mime ?? 'application/octet-stream').slice(0, 100);
    const name = String(body.name ?? 'arquivo');
    if (!Number.isFinite(size) || size < 0) return json({ error: 'bad_size' }, 400);
    if (!sendable(mime, name)) return json({ error: 'unsupported_format' }, 415);
    const plan = await planOf(supabase);
    const max = plan.max[kindOf(mime)];
    if (size > max) return json({ error: 'file_too_large', max, plan: plan.plan }, 413);
    // Acima de 5 GB o R2 não aceita um envio só: o app manda em partes
    if (size > SINGLE_PUT_MAX) return json({ error: 'use_multipart' }, 413);
    const refused = refuse(plan, size, 1);
    if (refused) return refused;
    const prefix = await newKeyPrefix(plan);
    if (!prefix) return json({ error: 'plan_limit', limit: 'dependent', plan: plan.plan }, 403);
    const key = `${prefix}${randomName()}.${extensionFor(mime, name)}`;
    const uploadUrl = await presign('PUT', key, UPLOAD_EXPIRES, { 'Content-Type': mime });
    return json({ key, uploadUrl, expiresIn: UPLOAD_EXPIRES });
  }

  // ── Envio em partes (arquivos grandes, sem limite de tamanho) ──
  if (action === 'multipart-start') {
    const size = Number(body.size ?? 0);
    const mime = String(body.mime ?? 'application/octet-stream').slice(0, 100);
    const name = String(body.name ?? 'arquivo');
    if (!Number.isFinite(size) || size <= 0) return json({ error: 'bad_size' }, 400);
    if (!sendable(mime, name)) return json({ error: 'unsupported_format' }, 415);
    const plan = await planOf(supabase);
    const max = plan.max[kindOf(mime)];
    if (size > max) return json({ error: 'file_too_large', max, plan: plan.plan }, 413);
    const refused = refuse(plan, size, 1);
    if (refused) return refused;
    const prefix = await newKeyPrefix(plan);
    if (!prefix) return json({ error: 'plan_limit', limit: 'dependent', plan: plan.plan }, 403);
    const key = `${prefix}${randomName()}.${extensionFor(mime, name)}`;
    const res = await r2.fetchQuery(key, { uploads: '' }, { method: 'POST', headers: { 'Content-Type': mime } });
    const uploadId = /<UploadId>([^<]+)<\/UploadId>/.exec(await res.text())?.[1];
    if (!res.ok || !uploadId) return json({ error: 'multipart_failed', status: res.status }, 502);
    const partSize = Math.max(MIN_PART, Math.ceil(size / MAX_PARTS / MB) * MB);
    return json({ key, uploadId, partSize });
  }

  /** Envio em partes da própria pessoa (o caminho começa com o id dela ou, no funcionário, com o dele na empresa). */
  const multipartOf = async () => {
    const key = String(body.key ?? '');
    const uploadId = String(body.uploadId ?? '');
    if (key.includes('..') || !UPLOAD_ID.test(uploadId)) return null;
    if (key.startsWith(`${userId}/`)) return { key, uploadId };
    const member = key.includes('/m-') ? await prefixOfMember() : null;
    return member && key.startsWith(member) ? { key, uploadId } : null;
  };

  if (action === 'multipart-urls') {
    const mp = await multipartOf();
    if (!mp) return json({ error: 'bad_request' }, 400);
    const parts = (Array.isArray(body.parts) ? body.parts : [])
      .map(Number)
      .filter(n => Number.isInteger(n) && n >= 1 && n <= 10000)
      .slice(0, 50);
    const urls: Record<string, string> = {};
    for (const n of parts) {
      urls[n] = await presign('PUT', mp.key, PART_EXPIRES, undefined, { partNumber: String(n), uploadId: mp.uploadId });
    }
    return json({ urls, expiresIn: PART_EXPIRES });
  }

  if (action === 'multipart-complete') {
    const mp = await multipartOf();
    if (!mp) return json({ error: 'bad_request' }, 400);
    // As partes que chegaram (o R2 guarda o ETag de cada uma): o app não precisa ler o ETag
    const parts: Array<{ n: number; etag: string; size: number }> = [];
    let marker = '0';
    for (let page = 0; page < 20; page++) {
      const res = await r2.fetchQuery(mp.key, { uploadId: mp.uploadId, 'max-parts': '1000', 'part-number-marker': marker }, { method: 'GET' });
      if (!res.ok) return json({ error: 'multipart_failed', status: res.status }, 502);
      const xml = await res.text();
      for (const m of xml.matchAll(/<Part>([\s\S]*?)<\/Part>/g)) {
        const n = Number(/<PartNumber>(\d+)<\/PartNumber>/.exec(m[1])?.[1]);
        const etag = /<ETag>([^<]+)<\/ETag>/.exec(m[1])?.[1] ?? '';
        const size = Number(/<Size>(\d+)<\/Size>/.exec(m[1])?.[1] ?? 0);
        if (n && etag) parts.push({ n, etag: etag.replace(/&quot;/g, '"'), size });
      }
      if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) break;
      marker = /<NextPartNumberMarker>(\d+)<\/NextPartNumberMarker>/.exec(xml)?.[1] ?? '';
      if (!marker) break;
    }
    if (!parts.length) return json({ error: 'no_parts' }, 400);
    parts.sort((a, b) => a.n - b.n);
    const xml =
      '<CompleteMultipartUpload>' +
      parts.map(p => `<Part><PartNumber>${p.n}</PartNumber><ETag>${p.etag.replace(/"/g, '&quot;')}</ETag></Part>`).join('') +
      '</CompleteMultipartUpload>';
    const res = await r2.fetchQuery(mp.key, { uploadId: mp.uploadId }, { method: 'POST', headers: { 'Content-Type': 'application/xml' }, body: xml });
    const text = await res.text();
    if (!res.ok || /<Error>/.test(text)) return json({ error: 'multipart_failed', status: res.status }, 502);
    return json({ ok: true, size: parts.reduce((sum, p) => sum + p.size, 0) });
  }

  if (action === 'multipart-abort') {
    const mp = await multipartOf();
    if (!mp) return json({ error: 'bad_request' }, 400);
    const res = await r2.fetchQuery(mp.key, { uploadId: mp.uploadId }, { method: 'DELETE' });
    return json({ ok: res.ok || res.status === 404 });
  }

  if (action === 'sign') {
    // Os da pessoa e os compartilhados com ela (a tabela, com as regras RLS, diz o que ela pode ler)
    const asked = (Array.isArray(body.keys) ? body.keys : []).filter((k): k is string => typeof k === 'string' && !k.includes('..')).slice(0, MAX_BATCH);
    const others = asked.filter(k => !k.startsWith(`${userId}/`));
    let readable = new Set<string>();
    if (others.length) {
      const { data: rows } = await supabase.from('locker_files').select('object_key').eq('storage', 'r2').in('object_key', others);
      readable = new Set((rows ?? []).map((r: { object_key: string }) => r.object_key));
    }
    const keys = asked.filter(k => k.startsWith(`${userId}/`) || readable.has(k));
    const urls: Record<string, string> = {};
    for (const key of keys) urls[key] = await presign('GET', key, DOWNLOAD_EXPIRES);
    return json({ urls, expiresIn: DOWNLOAD_EXPIRES });
  }

  if (action === 'delete') {
    const keys = ownKeys(body.keys);
    let deleted = 0;
    for (const key of keys) {
      const res = await r2.fetch(key, { method: 'DELETE' });
      if (res.ok || res.status === 404) deleted++;
    }
    return json({ deleted });
  }

  if (action === 'copy') {
    const keys = ownKeys(body.keys);
    if (!keys.length) return json({ copies: {} });
    // O tamanho vem da tabela (RLS: só os arquivos da pessoa)
    const { data: rows } = await supabase.from('locker_files').select('object_key, size_bytes').in('object_key', keys);
    const sizes = new Map((rows ?? []).map((r: { object_key: string; size_bytes: number }) => [r.object_key, Number(r.size_bytes) || 0]));
    const total = keys.reduce((sum, k) => sum + (sizes.get(k) ?? 0), 0);
    const refused = refuse(await planOf(supabase), total, sizes.size);
    if (refused) return refused;
    const copies: Record<string, string> = {};
    for (const key of keys) {
      if (!sizes.has(key)) continue;
      const ext = /.([a-z0-9]{1,8})$/i.exec(key)?.[1] ?? 'bin';
      const to = `${userId}/${randomName()}.${ext}`;
      const res = await r2.copy(key, to);
      if (res.ok) copies[key] = to;
    }
    return json({ copies });
  }

  return json({ error: 'unknown_action' }, 400);
});

async function usageOf(
  supabase: ReturnType<typeof createClient>,
): Promise<{ used: number; limit: number; plan: string } | null> {
  const { data, error } = await supabase.rpc('locker_usage');
  if (error) return null;
  const row = Array.isArray(data) ? data[0] : data;
  return {
    used: Number(row?.used_bytes ?? 0),
    limit: Number(row?.limit_bytes ?? 107374182400),
    plan: String(row?.plan ?? 'basic'),
  };
}

type Plan = {
  plan: string;
  used: number;
  files: number;
  /** Espaço do plano (null = sem limite) */
  limit: number | null;
  /** Quantos arquivos a conta pode ter (null = sem limite) */
  maxFiles: number | null;
  /** Dependente da conta empresa (não guarda arquivos próprios) */
  dependent: boolean;
  /** Tamanho máximo de cada arquivo, por tipo */
  max: Record<'image' | 'video' | 'other', number>;
};

const kindOf = (mime: string) => (mime.startsWith('image/') ? 'image' : mime.startsWith('video/') ? 'video' : 'other');

/** O plano que vale agora, com o que a conta já usou (supabase/plans.sql: my_plan). */
async function planOf(supabase: ReturnType<typeof createClient>): Promise<Plan> {
  const { data, error } = await supabase.rpc('my_plan');
  if (error || !data) {
    const usage = await usageOf(supabase);
    return usage ? { ...FALLBACK, used: usage.used, limit: usage.limit } : FALLBACK;
  }
  const p = data as { plan: string; role?: string; used_bytes: number; files: number; limits: Record<string, number | null> };
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    plan: p.plan,
    used: Number(p.used_bytes) || 0,
    files: Number(p.files) || 0,
    limit: num(p.limits.limit_bytes),
    maxFiles: num(p.limits.max_files),
    dependent: p.role === 'dependent',
    max: {
      image: num(p.limits.max_image_bytes) ?? Infinity,
      video: num(p.limits.max_video_bytes) ?? Infinity,
      other: num(p.limits.max_other_bytes) ?? Infinity,
    },
  };
}

/** Nome aleatório: ninguém adivinha o caminho de outro arquivo. */
function randomName(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${Date.now().toString(36)}-${Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')}`;
}

function extensionFor(mime: string, name: string): string {
  const fromType = EXTENSION_BY_TYPE[mime.toLowerCase()];
  if (fromType) return fromType;
  const fromName = /\.([a-z0-9]{2,5})$/i.exec(name)?.[1];
  return (fromName ?? 'bin').toLowerCase();
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
}
