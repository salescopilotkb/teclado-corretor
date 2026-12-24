/**
 * Funcionário de uma conta empresa: o que a empresa põe chega sozinho.
 *
 *  - PRODUTOS: ficam na cópia da nuvem da empresa (R2). A função "backup" (ação
 *    "company") entrega só as pastas de produtos dela; o aparelho guarda em
 *    Repo.setCompanyFolders e o app e o teclado mostram junto com as da pessoa
 *    (Repo.getCatalog), só para ver e enviar.
 *  - LOCKER: o da empresa já vem pelo locker.ts; aqui só se avisa quando mudou.
 *  - AVISO: a empresa muda o Locker ou os produtos e a linha dela em company_sync
 *    muda (supabase/company-sync.sql). O app do funcionário acompanha só essa linha
 *    em tempo real e busca de novo o que mudou. Sem tempo real (celular no fundo,
 *    internet que caiu), busca ao voltar para o app e de tempos em tempos.
 *
 * Não é (mais) funcionário: as pastas da empresa saem do aparelho.
 */
import { AppState } from 'react-native';
import { DEMO_MODE } from '../config/demo';
import { supabase } from '../services/supabase';
import { Repo, storage } from '../storage/storage';
import { getPlan, hasCompany, onPlanChange } from '../plans/plan';
import { pullLocker } from '../files/locker';
import type { ProductFolder } from '../types';

/** A versão da cópia da empresa que o aparelho já tem (não baixa de novo sem mudança). */
const ETAG_KEY = 'company.products.etag';
/** Sem tempo real: confere de novo neste intervalo, com o app aberto. */
const FALLBACK_MS = 5 * 60 * 1000;
/** Duas buscas dos produtos seguidas: no mínimo este intervalo (salvo aviso da empresa). */
const MIN_GAP_MS = 10_000;

const isDependent = () => getPlan().role === 'dependent';

const listeners = new Set<() => void>();
/** Os produtos da empresa mudaram no aparelho: recarregue a tela. */
export function onCompanyProductsChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

type CompanyReply = { company: string | null; folders?: unknown[]; unchanged?: boolean; etag?: string | null };

const isFolder = (x: unknown): x is ProductFolder =>
  !!x && typeof x === 'object' && typeof (x as ProductFolder).id === 'string' && Array.isArray((x as ProductFolder).products);

function save(folders: ProductFolder[], etag: string | null) {
  const before = JSON.stringify(Repo.getCompanyFolders());
  Repo.setCompanyFolders(folders);
  if (etag) storage.set(ETAG_KEY, etag);
  else storage.delete(ETAG_KEY);
  if (JSON.stringify(Repo.getCompanyFolders()) !== before) listeners.forEach(cb => cb());
}

let pulling: Promise<void> | null = null;
/** A empresa avisou no meio de uma busca: a que está em andamento pode trazer a versão anterior. */
let again = false;
/** Última busca que deu certo (sem internet não conta: tenta de novo logo). */
let lastPull = 0;
/** Pedido dentro do intervalo mínimo: em vez de se perder, roda quando ele acabar. */
let later: ReturnType<typeof setTimeout> | null = null;

/** Traz os produtos da empresa (force: logo depois do aviso dela, sem esperar o intervalo). */
export function pullCompanyProducts(force = false): Promise<void> {
  if (DEMO_MODE) return Promise.resolve();
  if (pulling) {
    if (force) again = true;
    return pulling;
  }
  const wait = lastPull + MIN_GAP_MS - Date.now();
  if (!force && wait > 0) {
    if (isDependent()) {
      later ??= setTimeout(() => {
        later = null;
        pullCompanyProducts();
      }, wait);
    }
    return Promise.resolve();
  }
  if (later) clearTimeout(later);
  later = null;
  pulling = (async () => {
    do {
      again = false;
      await doPull().catch(() => {});
    } while (again);
  })().finally(() => {
    pulling = null;
  });
  return pulling;
}

async function doPull(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  if (!isDependent()) {
    if (Repo.getCompanyFolders().length) save([], null);
    return;
  }
  const etag = Repo.getCompanyFolders().length ? storage.getString(ETAG_KEY) : undefined;
  const { data: reply, error } = await supabase.functions.invoke<CompanyReply>('backup', {
    body: { action: 'company', ...(etag ? { etag } : {}) },
  });
  // Sem internet ou função antiga: fica o que estava
  if (error || !reply) return;
  lastPull = Date.now();
  if (reply.unchanged) return;
  // Empresa com a assinatura parada: fica o que estava (volta quando ela renovar)
  if (!reply.company) return;
  const folders = (Array.isArray(reply.folders) ? reply.folders : []).filter(isFolder).map(({ fromCompany: _f, ...f }) => f);
  save(folders, reply.etag ?? null);
}

// ── Aviso da empresa (tempo real) ──────────────────────────────────────────

let users = 0;
let channel: ReturnType<typeof supabase.channel> | null = null;
let appStateSub: { remove: () => void } | null = null;
let offPlan: (() => void) | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
/** O que o aparelho já viu da linha da empresa (busca só o que mudou). */
let seen: { locker_at?: string; products_at?: string } = {};

function stopChannel() {
  if (channel) supabase.removeChannel(channel);
  channel = null;
  seen = {};
}

async function subscribe() {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId || channel || users === 0 || !isDependent()) return;
  const { data: company, error } = await supabase.rpc('locker_company_for_me');
  if (error || typeof company !== 'string' || !company || channel || users === 0) return;
  channel = supabase
    .channel(`company-sync-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'company_sync', filter: `company_id=eq.${company}` }, payload => {
      const row = (payload.new ?? {}) as { locker_at?: string; products_at?: string };
      if (row.products_at !== seen.products_at) pullCompanyProducts(true);
      if (row.locker_at !== seen.locker_at) pullLocker(true).catch(() => {});
      seen = { locker_at: row.locker_at, products_at: row.products_at };
    })
    // Conectou (ou voltou a conectar): busca o que pode ter mudado enquanto estava fora
    .subscribe(status => {
      if (status === 'SUBSCRIBED') pullCompanyProducts();
    });
}

/**
 * Liga o acompanhamento (app logado, teclado aberto). Pode ser chamada por mais de
 * uma tela: só desliga quando a última sair.
 */
export function startCompanySync(): () => void {
  if (DEMO_MODE) return () => {};
  users++;
  pullCompanyProducts(true);
  if (users === 1) {
    appStateSub = AppState.addEventListener('change', state => {
      if (state === 'active') pullCompanyProducts();
    });
    timer = setInterval(() => {
      if (AppState.currentState !== 'active' || !isDependent()) return;
      pullCompanyProducts();
      pullLocker().catch(() => {});
    }, FALLBACK_MS);
    // Virou funcionário (entrou pelo convite) ou deixou de ser: liga ou desliga o aviso
    let wasDependent = isDependent();
    offPlan = onPlanChange(plan => {
      const now = plan.role === 'dependent';
      if (now === wasDependent) return;
      wasDependent = now;
      stopChannel();
      pullCompanyProducts(true);
      if (now) subscribe().catch(() => {});
    });
    subscribe().catch(() => {});
  }
  return () => {
    users = Math.max(0, users - 1);
    if (users > 0) return;
    appStateSub?.remove();
    appStateSub = null;
    offPlan?.();
    offPlan = null;
    if (timer) clearInterval(timer);
    timer = null;
    if (later) clearTimeout(later);
    later = null;
    stopChannel();
  };
}

/**
 * A empresa mudou os produtos (a cópia dela acabou de subir): avisa os funcionários.
 * Conta sem funcionários: o banco ignora. Sem internet ou banco antigo: nada acontece
 * (os funcionários pegam na próxima conferência).
 */
export function notifyCompanyProductsChanged(): void {
  if (DEMO_MODE || !hasCompany()) return;
  Promise.resolve(supabase.rpc('company_products_changed')).catch(() => {});
}
