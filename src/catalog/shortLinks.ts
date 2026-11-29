/**
 * Link curto dos produtos: keyconapp.com/l/<código>.
 *
 * O produto guarda o link que a pessoa cadastrou (datasheetUrl) e, quando já
 * tem, o curto (shortUrl) junto com o link para o qual ele foi feito (shortFor).
 * A mensagem ao cliente usa o curto só se ele ainda for do link atual; senão vai
 * o link original (sem internet, recém-trocado...). Nunca fica sem link.
 *
 * O código é por produto (supabase/short-links.sql): trocar o link mantém o
 * código e o destino é atualizado no servidor. Quem abre keyconapp.com/l/<código>
 * vai direto para o link do produto (server/keyconapp/l.php).
 *
 * syncShortLinks() gera o que falta: ao salvar um produto, ao abrir o app e o
 * teclado (junto com a cópia na nuvem). Também cobre os produtos antigos e os
 * atalhos de link (linkMessage em src/shortcuts).
 */
import { supabase } from '../services/supabase';
import { Repo } from '../storage/storage';
import type { Product } from '../types';

export const SHORT_LINK_BASE = 'https://keyconapp.com/l/';

/** Quantos produtos por vez (o resto fica para a próxima). */
const PER_RUN = 100;

type LinkFields = Pick<Product, 'datasheetUrl' | 'shortUrl' | 'shortFor'>;

/** O link que vai na mensagem: o curto, se já for do link atual; senão o original. */
export function productLink(p: LinkFields): string {
  const long = (p.datasheetUrl ?? '').trim();
  if (!long) return '';
  return p.shortUrl && p.shortFor === long ? p.shortUrl : long;
}

/** Tem link e ainda não tem o curto dele. */
const needsShort = (p: LinkFields) => {
  const long = (p.datasheetUrl ?? '').trim();
  return !!long && p.shortFor !== long;
};

let running: Promise<void> | null = null;
let again = false;

/** Gera os links curtos que faltam (logado e com internet; senão tenta da próxima vez). */
export function syncShortLinks(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await pass();
    } while (again);
  })()
    .catch(() => {})
    .finally(() => {
      running = null;
    });
  return running;
}

async function pass() {
  // Produtos e atalhos de link (o código é por item: "prod-..." ou "link-...")
  const products = Repo.getFolders()
    .flatMap(f => f.products)
    .filter(needsShort)
    .map(p => ({ kind: 'product' as const, id: p.id, url: p.datasheetUrl.trim() }));
  const shortcuts = Repo.getShortcuts()
    .links.filter(l => needsShort({ datasheetUrl: l.url, shortUrl: l.shortUrl, shortFor: l.shortFor }))
    .map(l => ({ kind: 'shortcut' as const, id: l.id, url: l.url.trim() }));
  const pending = [...products, ...shortcuts].slice(0, PER_RUN);
  if (!pending.length) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;

  let failures = 0;
  for (const item of pending) {
    const { data: code, error } = await supabase.rpc('shorten_link', { p_product_id: item.id, p_url: item.url });
    if (error || typeof code !== 'string' || !code) {
      // Sem internet ou servidor fora: para e tenta da próxima vez
      if (++failures >= 3) return;
      continue;
    }
    failures = 0;
    if (item.kind === 'shortcut') {
      // Grava só se o link do atalho não mudou enquanto o código era gerado
      const l = Repo.getShortcuts().links.find(x => x.id === item.id);
      if (l && l.url.trim() === item.url) Repo.saveLinkShortcut({ ...l, shortUrl: SHORT_LINK_BASE + code, shortFor: item.url });
      continue;
    }
    // Grava só se o link do produto não mudou enquanto o código era gerado
    const folder = Repo.getFolders().find(f => f.products.some(p => p.id === item.id));
    if (!folder) continue;
    Repo.mapProduct(folder.id, item.id, p =>
      (p.datasheetUrl ?? '').trim() === item.url ? { ...p, shortUrl: SHORT_LINK_BASE + code, shortFor: item.url } : p,
    );
  }
}
