/**
 * O que a conta principal escolheu mostrar para a equipe: atalhos (texto, áudio e
 * link), compromissos da agenda e clientes do CRM.
 *
 * Cada item é PRIVADO até a conta principal marcar "Equipe" nele (campo `team: true`
 * na cópia da nuvem). Sem a marca, nada sai: um app antigo que regrava o item sem o
 * campo deixa o item privado, nunca o contrário.
 *
 * Usado pela função "backup" (ação "company"), que entrega só isto aos funcionários, e
 * pelo app da conta principal, para saber se o que a equipe vê mudou. Sem nada do Deno
 * nem do aparelho: os dois importam este mesmo arquivo.
 */
export const TEAM_LISTS = ['texts', 'audios', 'links', 'agenda', 'crm'] as const;
export type TeamList = (typeof TEAM_LISTS)[number];
type Item = { id: string } & Record<string, unknown>;
export type TeamShare = Record<TeamList, Item[]>;

type Collections = Partial<Record<string, { items?: unknown }>> | null | undefined;

function sharedItems(collections: Collections, name: TeamList): Item[] {
  const items = collections?.[name]?.items;
  return (Array.isArray(items) ? items : [])
    .map(x => (x as { d?: unknown } | null)?.d)
    .filter((d): d is Item => !!d && typeof d === 'object' && typeof (d as Item).id === 'string' && (d as Item).team === true);
}

const without = (item: Item, ...fields: string[]): Item => {
  const out = { ...item };
  for (const f of ['team', ...fields]) delete out[f];
  return out;
};

export function teamShareOf(collections: Collections): TeamShare {
  const crm = sharedItems(collections, 'crm').map(l => without(l));
  const visible = new Set(crm.map(l => l.id));
  return {
    texts: sharedItems(collections, 'texts').map(x => without(x)),
    // O caminho do arquivo é de quem gravou (serve para apagar): a equipe só precisa do endereço
    audios: sharedItems(collections, 'audios').map(x => without(x, 'storagePath')),
    links: sharedItems(collections, 'links').map(x => without(x)),
    // O aviso é de quem marcou. O telefone e a mensagem do cliente só vão se o cliente também é da equipe
    agenda: sharedItems(collections, 'agenda').map(a =>
      typeof a.clientId === 'string' && visible.has(a.clientId)
        ? without(a, 'reminder', 'reminderAt')
        : without(a, 'reminder', 'reminderAt', 'clientId', 'clientPhone', 'message'),
    ),
    crm,
  };
}
