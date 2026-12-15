/**
 * A ordem que a pessoa escolheu arrastando (no teclado ou no app): vale para pastas e
 * arquivos do Locker, produtos, atalhos, compromissos da agenda e clientes.
 *
 * A posição fica gravada no próprio item (`position`, a partir de 1): assim ela vai junto
 * na cópia da nuvem, que compara item por item. Sem posição = nunca foi arrastado.
 */

export interface Ordered {
  id: string;
  position?: number;
}

/** Posições novas para a lista inteira, na ordem em que ela está (item igual = o mesmo objeto). */
export function numbered<T extends Ordered>(ordered: T[]): T[] {
  return ordered.map((item, i) => (item.position === i + 1 ? item : { ...item, position: i + 1 }));
}

/** Quem foi arrastado, na ordem escolhida; os que nunca foram vêm depois, como estavam. */
export function positionedFirst<T extends Ordered>(list: T[]): T[] {
  if (!list.some(x => x.position !== undefined)) return list;
  return [...list].sort((a, b) => (a.position ?? Number.MAX_SAFE_INTEGER) - (b.position ?? Number.MAX_SAFE_INTEGER));
}

/**
 * A pessoa arrastou uma parte da lista (ex.: só os clientes de uma etapa): os itens dessa
 * parte trocam de lugar entre si e o resto fica onde estava.
 */
export function mergeOrder<T extends Ordered>(all: T[], part: T[]): T[] {
  const ids = new Set(part.map(x => x.id));
  let next = 0;
  return all.map(item => (ids.has(item.id) ? part[next++] ?? item : item));
}

interface Dated extends Ordered {
  date: string;
  time?: string;
}

const when = (x: Dated) => `${x.date} ${x.time ?? ''}`;

/**
 * Agenda: por dia e hora até a pessoa arrastar. Depois vale a ordem dela, e um
 * compromisso novo entra antes do primeiro que acontece depois dele.
 */
export function orderAgenda<T extends Dated>(items: T[]): T[] {
  const byTime = [...items].sort((a, b) => when(a).localeCompare(when(b)));
  const placed = byTime.filter(x => x.position !== undefined).sort((a, b) => a.position! - b.position!);
  if (!placed.length) return byTime;
  for (const item of byTime) {
    if (item.position !== undefined) continue;
    const at = placed.findIndex(x => when(x) > when(item));
    if (at < 0) placed.push(item);
    else placed.splice(at, 0, item);
  }
  return placed;
}

/** Clientes: a ordem escolhida; sem ela, o contato mais recente primeiro (e cliente novo fica no topo). */
export function orderLeads<T extends Ordered & { lastContactAt?: string; createdAt?: string }>(leads: T[]): T[] {
  const key = (l: T) => l.lastContactAt ?? l.createdAt ?? '';
  return [...leads].sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || key(b).localeCompare(key(a)));
}
