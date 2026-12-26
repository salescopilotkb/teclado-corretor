/**
 * Locker: os arquivos da seção Arquivos na nuvem, sincronizados entre o app, o
 * teclado e o Locker web (locker.keyconapp.com).
 *
 *  - Os ARQUIVOS vão para o Cloudflare R2 (Edge Function "locker"): o app pede um
 *    link temporário, envia direto para o R2 e guarda "r2:<caminho>". Para enviar
 *    ao cliente, o teclado usa um link de download que vale 7 dias e é renovado
 *    antes de vencer.
 *  - A ORGANIZAÇÃO (pastas, nomes, o que vai para o teclado) fica nas tabelas
 *    locker_folders e locker_files do Supabase (supabase/locker.sql).
 *  - App e teclado continuam lendo a cópia local (Repo.getFiles): funciona sem
 *    internet e o teclado abre na hora. Cada mudança local entra numa fila e sobe
 *    quando der; as mudanças feitas em outro lugar chegam pelo tempo real.
 *
 * Enquanto o Locker não está instalado (sem as tabelas ou sem as chaves do R2),
 * tudo funciona como antes: só no aparelho e no bucket "media" do Supabase. O que
 * for feito nesse tempo fica na fila e sobe quando o Locker for instalado.
 *
 * Sem migração dos dados antigos: na fase de testes, o Locker começa do zero em
 * cada aparelho (resetOnce).
 */
import { AppState, Linking } from 'react-native';
import { DEMO_MODE } from '../config/demo';
import { getLanguage, t } from '../i18n';
import { supabase } from '../services/supabase';
import { renewSession } from '../services/session';
import { deleteUploadedMedia, sessionLostError, UploadError, uploadMedia } from '../services/mediaUpload';
import { isLockerPlan, LOCKER_PLANS, lockerSizeError } from './limits';
import { unsendableReason } from './sendable';
import { getPlan, limitMessage } from '../plans/plan';
import type { LockerPlanId } from './limits';
import type { LocalMedia, UploadedMedia } from '../services/mediaUpload';
import { Repo, storage } from '../storage/storage';
import type { FileFolder, FilesData, SavedFile } from '../types';
import { LOCKER_WEB_URL, replacedFile, savedFileType } from './files';
import { FileChunk } from '../native/FileChunk';
import { clearVideoCache } from '../native/SmartVideo';

const FUNCTION = 'locker';
const PENDING_KEY = 'locker.pending';
/** Limpeza única da versão do Locker: apaga do aparelho os arquivos de teste de antes. */
const RESET_KEY = 'locker.reset.v1';
/** Renova o link de download quando falta menos que isto para vencer. */
const RENEW_BEFORE_MS = 2 * 24 * 60 * 60 * 1000;
const R2_PREFIX = 'r2:';

// ── Chamadas à Edge Function ───────────────────────────────────────────────

type LockerReply<T> = { ok: true; data: T } | { ok: false; status: number; error: string; max?: number };

/**
 * Chama a função "locker" e devolve o erro já lido (sem lançar). Login recusado (401):
 * renova e tenta mais uma vez; sem internet para renovar, responde como falta de conexão.
 */
async function callLocker<T>(body: Record<string, unknown>): Promise<LockerReply<T>> {
  const first = await callLockerOnce<T>(body);
  if (first.ok || first.status !== 401) return first;
  const renewed = await renewSession().catch(() => 'offline' as const);
  if (renewed === 'ok') return callLockerOnce<T>(body);
  return renewed === 'offline' ? { ok: false, status: 0, error: 'offline' } : first;
}

async function callLockerOnce<T>(body: Record<string, unknown>): Promise<LockerReply<T>> {
  try {
    const { data, error } = await supabase.functions.invoke<T>(FUNCTION, { body });
    if (!error) return { ok: true, data: data as T };
    const context = (error as { context?: Response }).context;
    const status = context?.status ?? 0;
    let code = '';
    let max: number | undefined;
    try {
      const reply = await context?.json();
      code = String(reply?.error ?? '');
      if (typeof reply?.max === 'number') max = reply.max;
    } catch {
      // sem corpo JSON (função não publicada, sem internet)
    }
    return { ok: false, status, error: code || error.message || 'failed', max };
  } catch (e) {
    return { ok: false, status: 0, error: e instanceof Error ? e.message : 'failed' };
  }
}

/** O R2 ainda não está ligado (sem as chaves) ou a função não foi publicada: usa o jeito antigo. */
const r2Unavailable = (r: { ok: false; status: number; error: string }) =>
  r.error === 'r2_not_configured' || r.status === 404 || r.status === 503;

// ── Envio de arquivo ───────────────────────────────────────────────────────

/** Envio sem andar nada por este tempo: desiste (internet caiu no meio). */
const STALL_MS = 45_000;
const MB = 1024 * 1024;
/** A partir deste tamanho o arquivo vai em partes (sem limite de tamanho, ver a função locker). */
const MULTIPART_FROM = 100 * MB;
/** Tentativas de cada parte (internet de celular cai e volta). */
const PART_TRIES = 4;

async function blobOf(media: LocalMedia): Promise<Blob> {
  if (media.file) return media.file;
  const res = await fetch(media.uri);
  return res.blob();
}

/** Erro do envio com o status HTTP (403 = link vencido: pede outro). */
class PutError extends UploadError {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** PUT direto no R2 com o progresso (bytes enviados) e desistência se parar de andar. */
function putBlob(url: string, body: Blob, headers: Record<string, string>, onLoaded?: (bytes: number) => void): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    // Parado (nenhum byte por STALL_MS): desiste e libera os botões, em vez de esperar para sempre
    let lastMove = Date.now();
    xhr.upload.onprogress = e => {
      lastMove = Date.now();
      onLoaded?.(e.loaded);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new PutError(t('Não foi possível enviar o arquivo (erro {status}).', { status: xhr.status }), xhr.status));
    };
    xhr.onerror = () => reject(new PutError(t('Sem conexão com a internet. Verifique e tente de novo.'), 0));
    const watch = setInterval(() => {
      if (Date.now() - lastMove < STALL_MS) return;
      clearInterval(watch);
      xhr.abort();
      reject(new PutError(t('O envio parou (internet fraca ou instável). Tente de novo.'), 0));
    }, 5000);
    xhr.onloadend = () => clearInterval(watch);
    xhr.send(body);
  });
}

/** Mensagem pronta para um "não" da função locker ao começar um envio. */
function refusalOf(reply: { status: number; error: string; max?: number }, mime: string, size: number): UploadError {
  const sizes = getPlan().limits;
  if (reply.error === 'quota_exceeded') {
    return new UploadError(t('Seu Locker está cheio. Libere espaço ou mude de plano para enviar mais arquivos.'));
  }
  if (reply.error === 'file_too_large') return new UploadError(lockerSizeError(mime, size, sizes) ?? t('O arquivo é grande demais para o Locker.'));
  // Formato que não dá para colar na conversa (o servidor também recusa)
  if (reply.error === 'unsupported_format') return new UploadError(unsendableReason(mime) ?? t('Este formato não pode ser enviado pelo teclado (não dá para colar na conversa). Use foto (JPG, PNG), vídeo (MP4, MOV), áudio (M4A, MP3) ou PDF.'));
  // Plano grátis: até 3 arquivos (supabase/plans.sql)
  if (reply.error === 'plan_limit') return new UploadError(limitMessage('files', reply.max ?? 3));
  if (reply.status === 401) return sessionLostError();
  return new UploadError(t('Sem conexão com a internet. Verifique e tente de novo.'));
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Arquivo grande (vídeos de vários GB): vai em partes para o R2 (multipart), sem limite
 * de tamanho. Cada parte é lida sozinha (no celular, o FileChunk copia só aquele trecho;
 * na web, File.slice), então o arquivo nunca fica inteiro na memória. Uma parte que falha
 * tenta de novo algumas vezes; se o envio desistir, as partes já enviadas são apagadas.
 */
async function uploadInParts(media: LocalMedia, mime: string, size: number, onProgress?: (fraction: number) => void): Promise<string> {
  const start = await callLocker<{ key: string; uploadId: string; partSize: number }>({ action: 'multipart-start', name: media.name, mime, size });
  if (!start.ok) throw refusalOf(start, mime, size);
  const { key, uploadId, partSize } = start.data;
  const count = Math.ceil(size / partSize);
  const urls = new Map<number, string>();
  const urlFor = async (n: number): Promise<string> => {
    const known = urls.get(n);
    if (known) return known;
    // Links de 50 partes por vez (valem 6 horas)
    const parts = Array.from({ length: Math.min(50, count - n + 1) }, (_, i) => n + i);
    const reply = await callLocker<{ urls: Record<string, string> }>({ action: 'multipart-urls', key, uploadId, parts });
    if (!reply.ok) throw new PutError(t('Sem conexão com a internet. Verifique e tente de novo.'), 0);
    for (const [part, url] of Object.entries(reply.data.urls)) urls.set(Number(part), url);
    const url = urls.get(n);
    if (!url) throw new PutError(t('Não foi possível enviar o arquivo (erro {status}).', { status: 400 }), 400);
    return url;
  };

  let sent = 0;
  try {
    for (let n = 1; n <= count; n++) {
      const offset = (n - 1) * partSize;
      const length = Math.min(partSize, size - offset);
      for (let attempt = 1; ; attempt++) {
        let chunkPath: string | null = null;
        let body: Blob | null = null;
        try {
          if (media.file) {
            body = media.file.slice(offset, offset + length);
          } else {
            chunkPath = await FileChunk!.chunk(media.uri, offset, length);
            body = await (await fetch(chunkPath)).blob();
          }
          await putBlob(await urlFor(n), body, {}, loaded => onProgress?.(Math.min(0.99, (sent + Math.min(loaded, length)) / size)));
          break;
        } catch (e) {
          // Link vencido ou recusado: pede outro na próxima tentativa
          if (e instanceof PutError && e.status >= 400) urls.delete(n);
          if (attempt >= PART_TRIES) throw e;
          await wait(1500 * 2 ** (attempt - 1));
        } finally {
          // Solta a memória do pedaço e apaga o arquivo temporário
          (body as { close?: () => void } | null)?.close?.();
          if (chunkPath) FileChunk?.remove(chunkPath).catch(() => {});
        }
      }
      sent += length;
      onProgress?.(Math.min(0.99, sent / size));
    }
    const done = await callLocker<{ ok: boolean }>({ action: 'multipart-complete', key, uploadId });
    if (!done.ok) throw new UploadError(t('Não foi possível enviar o arquivo (erro {status}).', { status: done.status || 502 }));
    onProgress?.(1);
    return key;
  } catch (e) {
    callLocker({ action: 'multipart-abort', key, uploadId }).catch(() => {});
    throw e;
  }
}

/**
 * Envia o arquivo para o Locker (Cloudflare R2), sem limite de tamanho: até 100 MB num
 * envio só; maiores em partes. Sem o R2 configurado, envia para o bucket "media" do
 * Supabase, como antes. `onProgress` vai de 0 a 1.
 */
export async function uploadToLocker(media: LocalMedia, onProgress?: (fraction: number) => void): Promise<UploadedMedia> {
  if (DEMO_MODE) return uploadMedia(media, onProgress);
  // Limite do plano (null = sem limite por arquivo; conta só o espaço)
  const sizes = getPlan().limits;
  const early = lockerSizeError(media.mimeType, media.size, sizes);
  if (early) throw new UploadError(early);

  // Arquivo grande: em partes, sem ler o arquivo inteiro (um vídeo de vários GB não cabe na memória)
  let bigSize = media.file?.size ?? media.size ?? 0;
  if (!media.file && FileChunk && media.uri) bigSize = (await FileChunk.size(media.uri).catch(() => 0)) || bigSize;
  const canSplit = !!media.file || (!!FileChunk && !!media.uri);
  if (canSplit && bigSize > MULTIPART_FROM) {
    const mime = media.mimeType || media.file?.type || 'application/octet-stream';
    const tooBig = lockerSizeError(mime, bigSize, sizes);
    if (tooBig) throw new UploadError(tooBig);
    const key = await uploadInParts(media, mime, bigSize, onProgress);
    const urls = await signKeys([key]);
    return { url: urls[key]?.url ?? '', storagePath: R2_PREFIX + key, expiresAt: urls[key]?.expiresAt, mime, size: bigSize };
  }

  const blob = await blobOf(media);
  const size = media.size || blob.size;
  const mime = media.mimeType || blob.type || 'application/octet-stream';
  const tooBig = lockerSizeError(mime, size, sizes);
  if (tooBig) throw new UploadError(tooBig);

  const reply = await callLocker<{ key: string; uploadUrl: string }>({ action: 'upload', name: media.name, mime, size });
  if (!reply.ok) {
    if (r2Unavailable(reply)) return uploadMedia(media, onProgress);
    throw refusalOf(reply, mime, size);
  }

  // Direto para o R2 (o link assinado vale 1 hora)
  await putBlob(reply.data.uploadUrl, blob, { 'Content-Type': mime }, loaded => {
    if (size > 0) onProgress?.(Math.min(0.99, loaded / size));
  });
  onProgress?.(1);

  const key = reply.data.key;
  const urls = await signKeys([key]);
  return {
    url: urls[key]?.url ?? '',
    storagePath: R2_PREFIX + key,
    expiresAt: urls[key]?.expiresAt,
    mime,
    size,
  };
}

/** Links de download (7 dias) dos arquivos no R2. Falhou: devolve vazio. */
async function signKeys(keys: string[]): Promise<Record<string, { url: string; expiresAt: number }>> {
  if (!keys.length) return {};
  const out: Record<string, { url: string; expiresAt: number }> = {};
  for (let i = 0; i < keys.length; i += 100) {
    const reply = await callLocker<{ urls: Record<string, string>; expiresIn: number }>({ action: 'sign', keys: keys.slice(i, i + 100) });
    if (!reply.ok) break;
    const expiresAt = Date.now() + reply.data.expiresIn * 1000;
    for (const [key, url] of Object.entries(reply.data.urls)) out[key] = { url, expiresAt };
  }
  return out;
}

export const isLockerPath = (storagePath: string | undefined) => !!storagePath?.startsWith(R2_PREFIX);

// ── Linhas das tabelas ↔ dados do app ─────────────────────────────────────

interface FolderRow {
  id: string;
  parent_id: string | null;
  name: string;
  position?: number;
  in_keyboard?: boolean;
  created_at: string;
  visibility?: FileFolder['visibility'];
  share_token?: string;
  cover_url?: string | null;
  starred?: boolean;
  member_id?: string | null;
  team_hidden?: boolean;
  /** Só no item do funcionário: o Locker é o da empresa (preenchido ao subir). */
  user_id?: string;
}

interface FileRow {
  id: string;
  folder_id: string | null;
  name: string;
  kind: string;
  mime: string;
  size_bytes: number;
  storage: 'r2' | 'supabase' | 'link';
  object_key: string;
  url: string;
  duration: string | null;
  position?: number;
  in_keyboard?: boolean;
  created_at: string;
  share_token?: string;
  starred?: boolean;
  member_id?: string | null;
  team_hidden?: boolean;
  user_id?: string;
}

/**
 * O código do link (share_token) nasce na nuvem e nunca é enviado daqui: numa
 * pasta ou arquivo novo vale o padrão do banco; numa alteração, o que já existe.
 * A visibilidade só vai quando a pessoa escolheu (sem valor = privada).
 */
const folderRow = (f: FileFolder): FolderRow => ({
  id: f.id,
  parent_id: f.parentId ?? null,
  name: f.name,
  created_at: f.createdAt,
  ...(f.visibility ? { visibility: f.visibility } : {}),
  // Capa: só vai quando a pessoa escolheu ou tirou (banco sem a coluna não quebra a pasta)
  ...(f.coverUrl !== undefined ? { cover_url: f.coverUrl || null } : {}),
  ...keyboardFields(f),
  ...memberFields(f),
});

/**
 * Marca do teclado, ordem, estrela e "só para mim" (escondido da equipe): só vão
 * quando a pessoa mexeu (sem valor = o padrão do banco).
 */
function keyboardFields(item: { inKeyboard?: boolean; position?: number; starred?: boolean; teamHidden?: boolean }) {
  return {
    ...(item.inKeyboard !== undefined ? { in_keyboard: item.inKeyboard } : {}),
    ...(item.position !== undefined ? { position: item.position } : {}),
    ...(item.starred !== undefined ? { starred: item.starred } : {}),
    ...(item.teamHidden !== undefined ? { team_hidden: item.teamHidden } : {}),
  };
}

/** Item do funcionário: vai marcado com ele (o dono do Locker, a empresa, entra ao subir). */
const memberFields = (item: { memberId?: string }) => (item.memberId ? { member_id: item.memberId } : {});

function fileRow(f: SavedFile): FileRow {
  const path = f.storagePath ?? '';
  const storage: FileRow['storage'] = path.startsWith(R2_PREFIX) ? 'r2' : path ? 'supabase' : 'link';
  return {
    id: f.id,
    folder_id: f.folderId ?? null,
    name: f.title,
    kind: f.type,
    mime: f.mime ?? '',
    size_bytes: f.size ?? 0,
    storage,
    object_key: storage === 'r2' ? path.slice(R2_PREFIX.length) : path,
    // No R2 o link é temporário: não vai para a tabela
    url: storage === 'r2' ? '' : f.url,
    duration: f.duration ?? null,
    created_at: f.createdAt,
    ...keyboardFields(f),
    ...memberFields(f),
  };
}

const folderFrom = (r: FolderRow): FileFolder => ({
  id: r.id,
  name: r.name,
  parentId: r.parent_id ?? null,
  createdAt: r.created_at,
  visibility: r.visibility ?? 'private',
  shareToken: r.share_token || undefined,
  inKeyboard: r.in_keyboard ?? true,
  position: positionOf(r.position ?? 0),
  ...(r.cover_url ? { coverUrl: r.cover_url } : {}),
  ...(r.starred ? { starred: true } : {}),
  ...(r.member_id ? { memberId: r.member_id } : {}),
  ...(r.team_hidden ? { teamHidden: true } : {}),
});

/** 0 é a posição padrão do banco (nunca reordenado): no app, sem posição. As escolhidas começam em 1. */
const positionOf = (p: number) => (p > 0 ? p : undefined);

function fileFrom(r: FileRow, local: SavedFile | undefined): SavedFile {
  const storagePath = r.storage === 'r2' ? R2_PREFIX + r.object_key : r.storage === 'supabase' ? r.object_key : undefined;
  // R2: aproveita o link que o aparelho já tem (a renovação vem depois)
  const keepLink = r.storage === 'r2' && local?.storagePath === storagePath;
  return {
    id: r.id,
    folderId: r.folder_id ?? null,
    type: savedFileType(r.kind, r.mime, r.name),
    title: r.name,
    url: r.storage === 'r2' ? (keepLink ? local!.url : '') : r.url,
    urlExpiresAt: keepLink ? local!.urlExpiresAt : undefined,
    storagePath,
    duration: r.duration ?? undefined,
    createdAt: r.created_at,
    mime: r.mime || undefined,
    size: Number(r.size_bytes) || undefined,
    shareToken: r.share_token || undefined,
    inKeyboard: r.in_keyboard ?? true,
    position: positionOf(r.position ?? 0),
    ...(r.starred ? { starred: true } : {}),
    ...(r.member_id ? { memberId: r.member_id } : {}),
    ...(r.team_hidden ? { teamHidden: true } : {}),
  };
}

// ── Fila de mudanças locais ────────────────────────────────────────────────

type Op =
  | { kind: 'folder'; id: string; row: FolderRow }
  | { kind: 'file'; id: string; row: FileRow }
  | { kind: 'deleteFolder'; id: string }
  | { kind: 'deleteFile'; id: string }
  /** Para a lixeira (como no Locker web): volta pela Lixeira; some de vez em 30 dias. */
  | { kind: 'trashFolder'; id: string; at: string }
  | { kind: 'trashFile'; id: string; at: string };

const isFolderOp = (o: Op) => o.kind === 'folder' || o.kind === 'deleteFolder' || o.kind === 'trashFolder';

function readPending(): Op[] {
  try {
    const list = JSON.parse(storage.getString(PENDING_KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const writePending = (ops: Op[]) => storage.set(PENDING_KEY, JSON.stringify(ops));

/** Dependente da conta empresa: o Locker é o da empresa, só para ler (supabase/plans.sql, seção 7). */
const isDependent = () => getPlan().role === 'dependent';

/**
 * De quem é o Locker que esta conta vê: o dela ou, no dependente, o da empresa
 * (null = dependente com a empresa bloqueada). Guardado por login.
 */
let ownerCache: { userId: string; ownerId: string | null } | null = null;
async function lockerOwner(userId: string): Promise<string | null> {
  if (ownerCache?.userId === userId) return ownerCache.ownerId;
  const { data, error } = await supabase.rpc('locker_company_for_me');
  // Sem a função (plans.sql não rodou) ou sem empresa: o próprio Locker
  const company = !error && typeof data === 'string' ? data : null;
  const ownerId = company ?? (isDependent() ? null : userId);
  ownerCache = { userId, ownerId };
  return ownerId;
}

/** Entra na fila (a mudança mais nova do mesmo item substitui a anterior) e sobe logo. */
function enqueue(op: Op) {
  if (DEMO_MODE) return;
  // Funcionário: só sobe o que é dele (o da empresa, só a empresa muda; apagar é por pedido)
  if (isDependent() && !((op.kind === 'folder' || op.kind === 'file') && op.row.member_id)) return;
  const same = (o: Op) => o.id === op.id && isFolderOp(o) === isFolderOp(op);
  writePending([...readPending().filter(o => !same(o)), op]);
  scheduleFlush();
}

let flushTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleFlush() {
  if (flushTimer) clearTimeout(flushTimer);
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flush().catch(() => {});
  }, 300);
}

/** As tabelas do Locker ainda não existem (supabase/locker.sql não foi rodado). */
const missingTable = (error: { code?: string; message?: string }) =>
  error.code === '42P01' || error.code === 'PGRST205' || /does not exist|could not find the table/i.test(error.message ?? '');

/**
 * O banco recusou a mudança por um motivo que não passa com o tempo: limite do plano,
 * pasta/arquivo de referência que não existe, valor inválido, coluna que não existe.
 * Erros sem código (sem internet) ou do servidor (5xx, 401, 429) voltam a tentar.
 */
function refusedForGood(result: { error: { code?: string; message?: string } | null; status?: number }): boolean {
  const err = result.error;
  if (!err) return false;
  if (/^plan_limit:/.test(err.message ?? '')) return true;
  const status = result.status ?? 0;
  if (!status || status >= 500 || status === 401 || status === 408 || status === 429) return false;
  // 23xxx: regra do banco (chave estrangeira, único, obrigatório); 22xxx: valor inválido;
  // PGRST1xx/2xx: pedido que o PostgREST nunca vai aceitar; 42501: sem permissão (RLS)
  return /^(23|22|PGRST[12]|42501|42703)/.test(err.code ?? '') || status === 400 || status === 403 || status === 409;
}

/** Guarda as últimas recusas (para entender um problema de sincronização sem o celular). */
const REFUSED_KEY = 'locker.refused';
function rememberRefusal(op: Op, err: { code?: string; message?: string }) {
  try {
    const list = JSON.parse(storage.getString(REFUSED_KEY) ?? '[]') as unknown[];
    const entry = { at: new Date().toISOString(), kind: op.kind, id: op.id, code: err.code ?? '', message: (err.message ?? '').slice(0, 200) };
    storage.set(REFUSED_KEY, JSON.stringify([...list, entry].slice(-20)));
  } catch {
    // diagnóstico só: nunca atrapalha a fila
  }
}

const FILE_COLS = 'id, folder_id, name, kind, mime, size_bytes, storage, object_key, url, duration, position, in_keyboard, created_at, share_token, starred';

let installed: boolean | null = null;
/** O banco já tem o espaço de cada funcionário (supabase/locker-members.sql)? */
let membersInstalled: boolean | null = null;
/** O banco já tem o "só para mim" da empresa (supabase/company-sync.sql)? */
let teamInstalled: boolean | null = null;
let flushing: Promise<boolean> | null = null;

/** Sobe a fila na ordem. true = a fila esvaziou. */
function flush(): Promise<boolean> {
  if (!flushing) {
    flushing = doFlush().finally(() => {
      flushing = null;
    });
  }
  return flushing;
}

async function doFlush(): Promise<boolean> {
  if (DEMO_MODE || installed === false) return false;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return false;
  let ops = readPending();
  while (ops.length) {
    const op = ops[0];
    // Item do funcionário: fica no Locker da empresa (a cópia da fila não muda: ela sai da fila comparando)
    let row: FolderRow | FileRow | null = op.kind === 'folder' || op.kind === 'file' ? op.row : null;
    if (row?.member_id && !row.user_id) {
      const companyId = await lockerOwner(data.session.user.id);
      if (!companyId) return false;
      row = { ...row, user_id: companyId };
    }
    let result =
      op.kind === 'folder'
        ? await supabase.from('locker_folders').upsert(row as FolderRow)
        : op.kind === 'file'
          ? await supabase.from('locker_files').upsert(row as FileRow)
          : op.kind === 'deleteFolder'
            ? await supabase.from('locker_folders').delete().eq('id', op.id)
            : op.kind === 'trashFolder'
              ? await supabase.from('locker_folders').update({ trashed_at: op.at }).eq('id', op.id)
              : op.kind === 'trashFile'
                ? await supabase.from('locker_files').update({ trashed_at: op.at }).eq('id', op.id)
                : await supabase.from('locker_files').delete().eq('id', op.id);
    // Banco sem a coluna da capa (supabase/locker-cover.sql não rodou): a pasta sobe sem ela
    if (result.error && op.kind === 'folder' && 'cover_url' in op.row && /cover_url/i.test(result.error.message ?? '')) {
      const { cover_url: _cover, ...rest } = row as FolderRow;
      row = rest;
      result = await supabase.from('locker_folders').upsert(rest);
    }
    // Banco sem o "só para mim" (supabase/company-sync.sql não rodou): sobe sem ele
    if (result.error && row && 'team_hidden' in row && /team_hidden/i.test(result.error.message ?? '')) {
      const { team_hidden: _hidden, ...rest } = row;
      result = op.kind === 'folder' ? await supabase.from('locker_folders').upsert(rest as FolderRow) : await supabase.from('locker_files').upsert(rest as FileRow);
    }
    if (result.error) {
      if (missingTable(result.error)) installed = false;
      // Sem internet, sessão vencida, servidor fora ou Locker não instalado: tenta de novo
      // depois, na mesma ordem. Recusado DE VEZ pelo banco (limite do plano, pasta que não
      // existe lá, dado inválido): sai da fila e fica só no aparelho. Antes, uma recusa
      // assim travava a fila para sempre: nada mais subia (arquivos novos, pasta virando
      // "só com o link"), e o link mandado ao cliente abria como "desativado".
      if (!refusedForGood(result)) return false;
      rememberRefusal(op, result.error);
    }
    // Tira da fila o que subiu (outra mudança pode ter entrado enquanto isso)
    ops = readPending().filter(o => o !== op && !(o.kind === op.kind && o.id === op.id && JSON.stringify(o) === JSON.stringify(op)));
    writePending(ops);
  }
  return true;
}

// ── O que o app e o teclado chamam no lugar do Repo ────────────────────────

export function lockerSaveFolder(folder: FileFolder) {
  Repo.saveFileFolder(folder);
  enqueue({ kind: 'folder', id: folder.id, row: folderRow(folder) });
}

export function lockerSaveFile(file: SavedFile) {
  Repo.saveFile(file);
  enqueue({ kind: 'file', id: file.id, row: fileRow(file) });
}

/** "Trocar arquivo": grava a versão nova (mesmo id, links e lugar no teclado) e apaga a antiga. */
export function lockerReplaceFile(file: SavedFile, media: LocalMedia, uploaded: UploadedMedia) {
  lockerSaveFile(replacedFile(file, media, uploaded));
  if (file.storagePath && file.storagePath !== uploaded.storagePath) deleteUploadedMedia(file.storagePath);
}

/** Exclui a pasta com as subpastas e os arquivos (na nuvem, a exclusão leva tudo junto). */
export function lockerDeleteFolder(folderId: string): SavedFile[] {
  const removed = Repo.deleteFileFolder(folderId);
  enqueue({ kind: 'deleteFolder', id: folderId });
  return removed;
}

export function lockerDeleteFile(id: string) {
  Repo.deleteFile(id);
  enqueue({ kind: 'deleteFile', id });
}

/** Pasta para a lixeira (com o que tem dentro), como no Locker web: dá para restaurar. */
export function lockerTrashFolder(folderId: string) {
  Repo.deleteFileFolder(folderId);
  enqueue({ kind: 'trashFolder', id: folderId, at: new Date().toISOString() });
}

/** Arquivo para a lixeira, como no Locker web: dá para restaurar. */
export function lockerTrashFile(id: string) {
  Repo.deleteFile(id);
  enqueue({ kind: 'trashFile', id, at: new Date().toISOString() });
}

// ── Lixeira (só com internet, como no Locker web) ─────────────────────────

export interface LockerTrash {
  folders: (FileFolder & { trashedAt: string })[];
  files: (SavedFile & { trashedAt: string })[];
}

/** O que está na lixeira (o que está dentro de uma pasta da lixeira vai junto com ela). */
export async function lockerTrash(): Promise<LockerTrash> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return { folders: [], files: [] };
  const ownerId = await lockerOwner(userId);
  if (!ownerId) return { folders: [], files: [] };
  const [folders, files] = await Promise.all([
    supabase.from('locker_folders').select('id, parent_id, name, position, in_keyboard, created_at, visibility, share_token, starred, trashed_at').eq('user_id', ownerId).not('trashed_at', 'is', null),
    supabase.from('locker_files').select(`${FILE_COLS}, trashed_at`).eq('user_id', ownerId).not('trashed_at', 'is', null),
  ]);
  const error = folders.error ?? files.error;
  if (error) throw new Error(t('Não foi possível abrir a lixeira. Confira a internet e tente de novo.'));
  const folderRows = (folders.data ?? []) as (FolderRow & { trashed_at: string })[];
  const trashedFolders = new Set(folderRows.map(f => f.id));
  const out: LockerTrash = {
    // Só as de cima: a subpasta de uma pasta da lixeira vai e volta com ela
    folders: folderRows.filter(f => !f.parent_id || !trashedFolders.has(f.parent_id)).map(r => ({ ...folderFrom(r), trashedAt: r.trashed_at })),
    files: ((files.data ?? []) as (FileRow & { trashed_at: string })[])
      .filter(f => !f.folder_id || !trashedFolders.has(f.folder_id))
      .map(r => ({ ...fileFrom(r, undefined), trashedAt: r.trashed_at })),
  };
  const r2 = out.files.filter(f => isLockerPath(f.storagePath));
  if (r2.length) {
    const urls = await signKeys(r2.map(f => f.storagePath!.slice(R2_PREFIX.length)));
    for (const f of r2) f.url = urls[f.storagePath!.slice(R2_PREFIX.length)]?.url ?? '';
  }
  return out;
}

/** Tira da lixeira (volta para onde estava) e traz de novo para o aparelho. */
export async function lockerRestore(sel: { folders: string[]; files: string[] }): Promise<void> {
  const fail = () => new Error(t('Não foi possível restaurar. Confira a internet e tente de novo.'));
  if (sel.folders.length && (await supabase.from('locker_folders').update({ trashed_at: null }).in('id', sel.folders)).error) throw fail();
  if (sel.files.length && (await supabase.from('locker_files').update({ trashed_at: null }).in('id', sel.files)).error) throw fail();
  await pullLocker();
}

/** Exclui de vez (o arquivo sai do armazenamento e libera espaço). */
export async function lockerDeleteForever(trash: LockerTrash, sel: { folders: string[]; files: string[] }): Promise<void> {
  const fail = () => new Error(t('Não foi possível excluir. Confira a internet e tente de novo.'));
  const { data: auth } = await supabase.auth.getSession();
  const ownerId = auth.session ? await lockerOwner(auth.session.user.id) : null;
  if (!ownerId) throw fail();
  // Os arquivos de dentro das pastas (de qualquer nível) também saem do armazenamento
  const inside = sel.folders.length ? await filesUnder(ownerId, sel.folders) : [];
  const files = [...trash.files.filter(f => sel.files.includes(f.id)), ...inside];
  const r2Keys = files.filter(f => isLockerPath(f.storagePath)).map(f => f.storagePath!.slice(R2_PREFIX.length));
  for (let i = 0; i < r2Keys.length; i += 100) {
    const reply = await callLocker({ action: 'delete', keys: r2Keys.slice(i, i + 100) });
    if (!reply.ok && reply.error !== 'r2_not_configured') throw fail();
  }
  files.filter(f => f.storagePath && !isLockerPath(f.storagePath)).forEach(f => deleteUploadedMedia(f.storagePath));
  const ids = files.map(f => f.id);
  for (let i = 0; i < ids.length; i += 200) {
    if ((await supabase.from('locker_files').delete().in('id', ids.slice(i, i + 200))).error) throw fail();
  }
  // A pasta leva junto as subpastas (cascade no banco)
  if (sel.folders.length && (await supabase.from('locker_folders').delete().in('id', sel.folders)).error) throw fail();
}

/** Os arquivos das pastas e de todas as subpastas delas (na nuvem). */
async function filesUnder(ownerId: string, roots: string[]): Promise<SavedFile[]> {
  const { data: folders } = await supabase.from('locker_folders').select('id, parent_id').eq('user_id', ownerId);
  const ids = new Set(roots);
  let grew = true;
  while (grew) {
    grew = false;
    for (const f of (folders ?? []) as { id: string; parent_id: string | null }[]) {
      if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) {
        ids.add(f.id);
        grew = true;
      }
    }
  }
  const { data } = await supabase.from('locker_files').select(FILE_COLS).eq('user_id', ownerId).in('folder_id', [...ids]);
  return ((data ?? []) as FileRow[]).map(r => fileFrom(r, undefined));
}

// ── Sincronização ──────────────────────────────────────────────────────────

const listeners = new Set<() => void>();
/** Os arquivos mudaram por causa da nuvem (outro aparelho, o Locker web): recarregue a tela. */
export function onLockerChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

let pulling: Promise<void> | null = null;
/** Mudou na nuvem no meio de uma busca: a que está em andamento pode trazer a versão anterior. */
let pullAgain = false;

/**
 * Traz da nuvem e atualiza a cópia local (e renova os links do R2).
 * changed: a nuvem avisou que mudou (uma busca em andamento é repetida no fim).
 */
export function pullLocker(changed = false): Promise<void> {
  if (pulling && changed) pullAgain = true;
  if (!pulling) {
    pulling = (async () => {
      do {
        pullAgain = false;
        await doPull();
      } while (pullAgain);
    })().finally(() => {
      pulling = null;
    });
  }
  return pulling;
}

/**
 * Uma pasta na lixeira (Locker web) não vem da nuvem, mas o que está dentro dela vem:
 * tira as subpastas e os arquivos cuja pasta não existe mais aqui.
 */
function dropInsideTrash(data: FilesData) {
  const ids = new Set(data.folders.map(f => f.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const f of data.folders) {
      if (f.parentId && !ids.has(f.parentId) && ids.has(f.id)) {
        ids.delete(f.id);
        changed = true;
      }
    }
  }
  data.folders = data.folders.filter(f => ids.has(f.id));
  data.files = data.files.filter(f => !f.folderId || ids.has(f.folderId));
}

async function doPull(): Promise<void> {
  if (DEMO_MODE) return;
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return;

  // O que mudou aqui sobe antes: a nuvem não pode desfazer uma mudança que ainda não chegou
  if (readPending().length && !(await flush())) return;

  // Dependente: o Locker da empresa (bloqueada: fica o que estava, até ela renovar)
  ownerCache = null;
  const ownerId = await lockerOwner(userId);
  if (!ownerId) return;

  const FOLDER_COLS = 'id, parent_id, name, position, in_keyboard, created_at, visibility, share_token, starred';
  // A empresa não vê aqui o espaço dos funcionários (fica nas bolinhas, à parte); o
  // funcionário vê o da empresa e o dele (o banco não manda o dos colegas)
  const read = async (members: boolean) => {
    const memberCol = (members ? ', member_id' : '') + (members && teamInstalled !== false ? ', team_hidden' : '');
    const scope = <Q extends { is: (c: string, v: null) => Q }>(q: Q) => (members && !isDependent() ? q.is('member_id', null) : q);
    const readFolders = async () => {
      const withCover = await scope(supabase.from('locker_folders').select(`${FOLDER_COLS}, cover_url${memberCol}`).eq('user_id', ownerId).is('trashed_at', null));
      // Banco sem a coluna da capa ainda: lê sem ela
      if (withCover.error && /cover_url/i.test(withCover.error.message ?? '')) {
        return scope(supabase.from('locker_folders').select(`${FOLDER_COLS}${memberCol}`).eq('user_id', ownerId).is('trashed_at', null));
      }
      return withCover;
    };
    return Promise.all([readFolders(), scope(supabase.from('locker_files').select(`${FILE_COLS}${memberCol}`).eq('user_id', ownerId).is('trashed_at', null))]);
  };
  let [folders, files] = await read(membersInstalled !== false);
  // Banco sem o "só para mim" (supabase/company-sync.sql não rodou): lê sem ele
  if (teamInstalled !== false && /team_hidden/i.test((folders.error ?? files.error)?.message ?? '')) {
    teamInstalled = false;
    [folders, files] = await read(membersInstalled !== false);
  } else if (!folders.error && !files.error && membersInstalled !== false) teamInstalled = teamInstalled ?? true;
  // Banco sem o espaço dos funcionários (supabase/locker-members.sql não rodou): lê como antes
  if (membersInstalled !== false && /member_id/i.test((folders.error ?? files.error)?.message ?? '')) {
    membersInstalled = false;
    [folders, files] = await read(false);
  } else if (!folders.error && !files.error) membersInstalled = membersInstalled ?? true;
  const error = folders.error ?? files.error;
  if (error) {
    if (missingTable(error)) installed = false;
    return;
  }
  installed = true;
  const local = Repo.getFiles();

  const byId = new Map(local.files.map(f => [f.id, f]));
  const next: FilesData = {
    folders: (folders.data as unknown as FolderRow[]).map(folderFrom),
    files: (files.data as unknown as FileRow[]).map(r => fileFrom(r, byId.get(r.id))),
  };
  dropInsideTrash(next);

  // Links do R2 que faltam ou vencem logo
  const stale = next.files.filter(f => isLockerPath(f.storagePath) && (!f.url || (f.urlExpiresAt ?? 0) - Date.now() < RENEW_BEFORE_MS));
  if (stale.length) {
    const urls = await signKeys(stale.map(f => f.storagePath!.slice(R2_PREFIX.length)));
    for (const f of stale) {
      const signed = urls[f.storagePath!.slice(R2_PREFIX.length)];
      if (signed) {
        f.url = signed.url;
        f.urlExpiresAt = signed.expiresAt;
      }
    }
  }

  if (JSON.stringify(next) !== JSON.stringify(local)) {
    Repo.setFiles(next);
    listeners.forEach(cb => cb());
  }
}

/**
 * Uma vez por aparelho, na primeira abertura desta versão: o Locker começa do zero
 * (os arquivos de antes eram de teste). Depois disso, o que vale é a nuvem.
 */
function resetOnce() {
  if (storage.getBoolean(RESET_KEY)) return;
  Repo.setFiles({ folders: [], files: [] });
  storage.delete(PENDING_KEY);
  storage.set(RESET_KEY, true);
  listeners.forEach(cb => cb());
}

let users = 0;
let channel: ReturnType<typeof supabase.channel> | null = null;
let pullTimer: ReturnType<typeof setTimeout> | null = null;
let appStateSub: { remove: () => void } | null = null;
/** Ao voltar para o app, busca de novo no máximo uma vez neste intervalo. */
const FOREGROUND_PULL_MS = 15_000;
let lastForegroundPull = 0;

/** Busca daqui a pouco (várias mudanças seguidas viram uma busca só). */
function pullSoon() {
  if (pullTimer) clearTimeout(pullTimer);
  pullTimer = setTimeout(() => pullLocker(true).catch(() => {}), 400);
}

/**
 * Liga a sincronização (app logado, teclado aberto). Pode ser chamada por mais de
 * uma tela: só desliga quando a última sair.
 */
export function startLockerSync(): () => void {
  if (DEMO_MODE) return () => {};
  resetOnce();
  users++;
  pullLocker().catch(() => {});
  if (users === 1) {
    // Celular no fundo derruba o tempo real e o que mudou nesse tempo não chega: ao
    // voltar, busca de novo (era por isso que o funcionário ficava sem o que a empresa pôs)
    appStateSub?.remove();
    appStateSub = AppState.addEventListener('change', state => {
      if (state !== 'active' || Date.now() - lastForegroundPull < FOREGROUND_PULL_MS) return;
      lastForegroundPull = Date.now();
      pullSoon();
    });
    supabase.auth.getSession().then(async ({ data }) => {
      const userId = data.session?.user.id;
      if (!userId || channel || users === 0) return;
      // Dependente: acompanha o Locker da empresa
      const ownerId = (await lockerOwner(userId)) ?? userId;
      if (channel || users === 0) return;
      channel = supabase
        .channel(`locker-${userId}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_folders', filter: `user_id=eq.${ownerId}` }, pullSoon)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'locker_files', filter: `user_id=eq.${ownerId}` }, pullSoon)
        // Conectou de novo (a internet voltou): busca o que mudou enquanto estava fora
        .subscribe(status => {
          if (status === 'SUBSCRIBED') pullSoon();
        });
    });
  }
  return () => {
    users = Math.max(0, users - 1);
    if (users > 0) return;
    appStateSub?.remove();
    appStateSub = null;
    if (channel) {
      supabase.removeChannel(channel);
      channel = null;
    }
  };
}

/**
 * Saiu da equipe da empresa: o Locker da empresa sai do aparelho e a conta passa a
 * ver (e acompanhar) o próprio Locker, que começa vazio.
 */
export function resetLockerOwner(): void {
  ownerCache = null;
  Repo.setFiles({ folders: [], files: [] });
  storage.delete(PENDING_KEY);
  clearVideoCache();
  if (channel) {
    supabase.removeChannel(channel);
    channel = null;
  }
  // Religa o acompanhamento para o dono novo, mantendo quantas telas estão usando
  if (users > 0) {
    const open = users;
    users = 0;
    startLockerSync();
    users = open;
  }
}

export { LOCKER_WEB_URL };

/**
 * Abre o Locker web no navegador já logado: o servidor (Edge Function
 * "locker-handoff") gera um link de entrada de uso único para a conta. Sem a
 * função publicada ou sem internet, abre a página de login do Locker.
 */
export async function openLockerWeb(path = '/', open: (url: string) => Promise<unknown> = url => Linking.openURL(url)): Promise<void> {
  // Demonstração: o Locker web de exemplo, no idioma do app (sem conta)
  let target = DEMO_MODE ? `${LOCKER_WEB_URL}/?demo=1&lang=${getLanguage()}` : `${LOCKER_WEB_URL}${path}`;
  if (!DEMO_MODE) {
    try {
      const { data, error } = await supabase.functions.invoke<{ url?: string }>('locker-handoff', { body: { path } });
      if (!error && data?.url) target = data.url;
    } catch {
      // abre sem a entrada automática
    }
  }
  await open(target);
}

/**
 * Link público do arquivo: abre sem login, para sempre (até o arquivo ir para a
 * lixeira). null = o arquivo ainda não chegou à nuvem (sem o código do link).
 */
export function lockerFileLink(file: SavedFile): string | null {
  return file.shareToken ? `${LOCKER_WEB_URL}/f/${file.shareToken}` : null;
}

/** Link da pasta: só abre se ela estiver como "só com o link" ou "pública". */
export function lockerFolderLink(folder: FileFolder): string | null {
  return folder.shareToken ? `${LOCKER_WEB_URL}/d/${folder.shareToken}` : null;
}

/** Quem pode ver a pasta pelo Locker (vai para a nuvem como qualquer mudança). */
export function setFolderVisibility(folder: FileFolder, visibility: NonNullable<FileFolder['visibility']>) {
  lockerSaveFolder({ ...folder, visibility });
}

export interface LockerUsage {
  used: number;
  limit: number;
  plan: LockerPlanId;
  /** true = calculado no aparelho (o Locker ainda não está instalado na nuvem). */
  estimate: boolean;
}

/**
 * Espaço usado e limite do plano, direto do banco (locker_usage: funciona mesmo
 * sem o R2). Sem o Locker instalado, estima pelos arquivos do aparelho (Basic).
 */
export async function lockerUsage(): Promise<LockerUsage> {
  const local = (): LockerUsage => ({
    used: Repo.getFiles().files.reduce((sum, f) => sum + (f.size ?? 0), 0),
    limit: LOCKER_PLANS.basic.bytes!,
    plan: 'basic',
    estimate: true,
  });
  if (DEMO_MODE) return local();
  try {
    const { data, error } = await supabase.rpc('locker_usage');
    if (error) return local();
    const row = Array.isArray(data) ? data[0] : data;
    const plan = isLockerPlan(row?.plan) ? row.plan : 'basic';
    return {
      used: Number(row?.used_bytes ?? 0),
      limit: Number(row?.limit_bytes ?? LOCKER_PLANS.basic.bytes),
      plan,
      estimate: false,
    };
  } catch {
    return local();
  }
}

// ── Conta empresa: o espaço de cada funcionário (supabase/locker-members.sql) ─

/** Funcionário: o id dele (vai em cada item que ele põe no Locker). null = não é funcionário. */
export async function myMemberId(): Promise<string | null> {
  if (!isDependent()) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

export interface CompanyMember {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/** Empresa: os funcionários, com o nome e a foto (as bolinhas no Locker). */
export async function companyMembers(): Promise<CompanyMember[]> {
  const { data, error } = await supabase.rpc('company_member_profiles');
  if (error || !Array.isArray(data)) return [];
  return (data as { member_id: string; name: string | null; email: string | null; avatar_url: string | null }[]).map(r => ({
    id: r.member_id,
    name: (r.name ?? '').trim(),
    email: r.email ?? '',
    avatarUrl: r.avatar_url || null,
  }));
}

/** Empresa: o Locker de um funcionário (o que ele pôs), com os links das fotos. */
export async function memberLocker(memberId: string): Promise<FilesData> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  if (!userId) return { folders: [], files: [] };
  const [folders, files] = await Promise.all([
    supabase.from('locker_folders').select('id, parent_id, name, position, in_keyboard, created_at, visibility, share_token, starred, member_id').eq('user_id', userId).eq('member_id', memberId).is('trashed_at', null),
    supabase.from('locker_files').select(`${FILE_COLS}, member_id`).eq('user_id', userId).eq('member_id', memberId).is('trashed_at', null),
  ]);
  if (folders.error || files.error) throw new Error(t('Não foi possível abrir o Locker do funcionário. Confira a internet e tente de novo.'));
  const out: FilesData = {
    folders: ((folders.data ?? []) as unknown as FolderRow[]).map(folderFrom),
    files: ((files.data ?? []) as unknown as FileRow[]).map(r => fileFrom(r, undefined)),
  };
  const r2 = out.files.filter(f => isLockerPath(f.storagePath));
  if (r2.length) {
    const urls = await signKeys(r2.map(f => f.storagePath!.slice(R2_PREFIX.length)));
    for (const f of r2) {
      const signed = urls[f.storagePath!.slice(R2_PREFIX.length)];
      if (signed) {
        f.url = signed.url;
        f.urlExpiresAt = signed.expiresAt;
      }
    }
  }
  return out;
}

export interface DeleteRequest {
  id: string;
  memberId: string;
  fileId: string | null;
  folderId: string | null;
  name: string;
  status: 'pending' | 'approved' | 'denied';
  createdAt: string;
}

const requestFrom = (r: {
  id: string;
  member_id: string;
  file_id: string | null;
  folder_id: string | null;
  name: string;
  status: DeleteRequest['status'];
  created_at: string;
}): DeleteRequest => ({
  id: r.id,
  memberId: r.member_id,
  fileId: r.file_id,
  folderId: r.folder_id,
  name: r.name,
  status: r.status,
  createdAt: r.created_at,
});

/**
 * Funcionário: pede à empresa para excluir um item dele (ele não apaga sozinho).
 * A empresa aprova (o item vai para a lixeira) ou recusa.
 */
export async function requestDeletion(item: { kind: 'file'; file: SavedFile } | { kind: 'folder'; folder: FileFolder }): Promise<void> {
  const { data: auth } = await supabase.auth.getSession();
  const userId = auth.session?.user.id;
  const companyId = userId ? await lockerOwner(userId) : null;
  if (!userId || !companyId) throw new Error(t('Não foi possível enviar o pedido. Confira a internet e tente de novo.'));
  // O item precisa estar na nuvem antes do pedido
  if (readPending().length) await flush();
  const { error } = await supabase.from('locker_delete_requests').insert({
    company_id: companyId,
    member_id: userId,
    file_id: item.kind === 'file' ? item.file.id : null,
    folder_id: item.kind === 'folder' ? item.folder.id : null,
    name: item.kind === 'file' ? item.file.title : item.folder.name,
  });
  // Já tinha pedido para este item: vale o pedido aberto
  if (error && error.code !== '23505') throw new Error(t('Não foi possível enviar o pedido. Confira a internet e tente de novo.'));
}

/** Pedidos de exclusão abertos: os da empresa (para decidir) ou, no funcionário, os dele. */
export async function pendingDeleteRequests(): Promise<DeleteRequest[]> {
  const { data, error } = await supabase
    .from('locker_delete_requests')
    .select('id, member_id, file_id, folder_id, name, status, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error || !Array.isArray(data)) return [];
  return data.map(requestFrom);
}

/** Empresa: aprova (o item vai para a lixeira) ou recusa o pedido. */
export async function decideDeleteRequest(id: string, approve: boolean): Promise<void> {
  const { error } = await supabase.from('locker_delete_requests').update({ status: approve ? 'approved' : 'denied' }).eq('id', id);
  if (error) throw new Error(t('Não foi possível salvar. Confira a internet e tente de novo.'));
  if (approve) await pullLocker().catch(() => {});
}
