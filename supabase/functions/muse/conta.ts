/**
 * Os dados de UMA conta KEYCON, nos mesmos lugares e formatos que o app usa: a cópia
 * na nuvem (função backup) e as tabelas do Locker. Só acrescenta: nada aqui apaga.
 * O limite do plano é conferido em cada gravação (no app, produtos e atalhos são
 * conferidos no aparelho; aqui quem confere é o servidor).
 *
 * Afiliado (pessoa da equipe de uma empresa): grava no que é dele, como no app (a cópia
 * dele e o espaço dele no Locker da empresa). Da empresa, só VÊ o que a conta principal
 * compartilhou, pela mesma regra da função backup (_shared/teamShare.ts).
 */
import { teamShareOf } from '../_shared/teamShare.ts';
import { planoDe } from './acesso.ts';
import { aleatorioHex, Aviso, certo } from './base.ts';
import type { Ambiente, Dado } from './base.ts';

const MAX_COPIA = 8 * 1024 * 1024;
const limpo = (s: unknown) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
export const igual = (a: unknown, b: unknown) => limpo(a) === limpo(b);
export const contem = (texto: unknown, busca: unknown) => limpo(texto).includes(limpo(busca));
export const novoId = (tipo: string) => `${tipo}-${Date.now()}-${aleatorioHex(3)}`;
export const nomeSolto = () => `${Date.now().toString(36)}-${aleatorioHex(12)}`;

/** O que fazer com a lista: gravar um item, ou devolver o que já existia. */
export type Mudanca = { item: Dado } | { existe: Dado };

export type Conta = Awaited<ReturnType<typeof abrirConta>>;

export async function abrirConta(a: Ambiente, uid: string) {
  const plano = await planoDe(a, uid);
  const limites: Dado = plano.limits ?? {};
  const afiliado = plano.role === 'dependent';
  const empresa: string | null = afiliado ? certo<Dado | null>(await a.banco.from('company_members').select('company_id').eq('member_id', uid).maybeSingle())?.company_id ?? null : null;
  // Saiu da equipe entre uma leitura e outra: não dá para saber de quem é o Locker
  if (afiliado && !empresa) throw new Aviso('A equipe desta conta acabou de mudar. Tente de novo.');
  /** Assinatura da empresa parada: nada dela aparece nem recebe arquivo, como no app. */
  const parada = afiliado && plano.status === 'blocked';
  /** De quem é o Locker onde esta conta grava. */
  const dono = empresa ?? uid;
  const chave = `backup/${uid}/data.json`;

  /** O plano não permite: diz o que falta e quem resolve. */
  const nomeDoPlano = plano.plan === 'free' ? 'grátis' : limites.name ?? 'atual';
  const semPlano = (motivo: string) =>
    new Aviso(`${motivo} Nada foi salvo. ${afiliado ? 'Quem cuida do plano é a conta principal da empresa: diga à pessoa para falar com ela.' : 'Para liberar, a pessoa assina um plano no app KEYCON, em Ajustes, Plano e assinatura.'}`);

  async function ler(de = chave): Promise<{ data: Dado; etag: string | null }> {
    const r = await a.r2.fetch(de, { method: 'GET' });
    if (r.status === 404) return { data: { v: 1, savedAt: 0, collections: {} }, etag: null };
    if (!r.ok) throw new Error(`cópia: ${r.status}`);
    const data = await r.json().catch(() => null);
    const etag = r.headers.get('ETag')?.replace(/^W\//, '');
    if (!etag || data?.v !== 1 || !data.collections || typeof data.collections !== 'object') throw new Aviso('A cópia do KEYCON na nuvem não está no formato esperado. Não gravei nada.');
    return { data, etag };
  }
  const itens = (data: Dado, nome: string): Dado[] => (Array.isArray(data.collections[nome]?.items) ? data.collections[nome].items : []);
  // Numa mesma chamada, uma leitura serve para várias listas
  let lida: Promise<{ data: Dado }> | undefined;
  const lista = async (nome: string): Promise<Dado[]> => itens((await (lida ??= ler())).data, nome).map(x => x.d).filter(Boolean);

  // O que a conta principal compartilhou com a equipe: só para ver
  let compartilhado: Promise<Record<string, Dado[]>> | undefined;
  const daEmpresa = () =>
    (compartilhado ??= (async (): Promise<Record<string, Dado[]>> => {
      if (!empresa || parada) return {};
      const { data } = await ler(`backup/${empresa}/data.json`);
      return { ...teamShareOf(data.collections), folders: itens(data, 'folders').map(x => x.d).filter(d => Array.isArray(d?.products)) };
    })());
  /** Para mostrar e responder: o que é da pessoa e o que a empresa compartilhou com ela. */
  const listaParaVer = async (nome: string): Promise<Dado[]> => {
    const [minha, dela] = await Promise.all([lista(nome), daEmpresa()]);
    return [...minha, ...(dela[nome] ?? []).map(x => ({ ...x, da_empresa: true }))];
  };

  /** Junta a mudança à cópia de AGORA; se um celular gravou no meio, lê de novo e refaz. */
  async function gravar(nome: string, mudar: (atuais: Dado[]) => Mudanca): Promise<{ item: Dado; ja_existia: boolean }> {
    lida = undefined;
    for (let i = 0; i < 5; i++) {
      const { data, etag } = await ler();
      const antes = itens(data, nome);
      const m = mudar(antes.map(x => x.d).filter(Boolean));
      if ('existe' in m) return { item: m.existe, ja_existia: true };
      const t = Date.now(), linha = { id: m.item.id, t, d: m.item };
      const depois = antes.some(x => x.id === linha.id) ? antes.map(x => (x.id === linha.id ? linha : x)) : [...antes, linha];
      const parte = data.collections[nome] ?? { deleted: {} };
      const corpo = JSON.stringify({ ...data, savedAt: t, collections: { ...data.collections, [nome]: { ...parte, items: depois } } });
      if (new TextEncoder().encode(corpo).length > MAX_COPIA) throw new Aviso('A conta chegou ao tamanho máximo da cópia na nuvem. Não gravei.');
      const r = await a.r2.fetch(chave, { method: 'PUT', body: corpo, headers: { 'Content-Type': 'application/json', ...(etag ? { 'If-Match': etag } : { 'If-None-Match': '*' }) } });
      if (r.ok) return { item: m.item, ja_existia: false };
      if (r.status !== 412 && r.status !== 409) throw new Error(`cópia: ${r.status}`);
      await new Promise(ok => setTimeout(ok, 80 * (i + 1)));
    }
    throw new Aviso('O KEYCON estava sendo usado em outro aparelho. Tente de novo em instantes.');
  }

  /** Atalhos e produtos: null = sem limite. */
  const cabe = (quantos: number, campo: string, oQue: string) => {
    const max = limites[campo];
    if (max !== null && max !== undefined && quantos >= Number(max)) throw semPlano(`O plano ${nomeDoPlano} permite ${max} ${oQue}, e já ${Number(max) === 1 ? 'tem 1' : `são ${quantos}`}.`);
  };
  const temParte = (parte: 'agenda' | 'crm', nome: string) => {
    if (!limites[parte]) throw semPlano(`O plano ${nomeDoPlano} não inclui ${nome}.`);
  };
  /** O arquivo cabe no plano? Mesma conta das funções locker e media. */
  const cabeArquivo = (tamanho: number, tipo: string, noLocker: boolean) => {
    if (noLocker && parada) throw semPlano('A assinatura da empresa está parada, e o Locker dela não recebe arquivos agora.');
    const max = limites[tipo === 'image' ? 'max_image_bytes' : tipo === 'video' ? 'max_video_bytes' : 'max_other_bytes'];
    if (max && tamanho > Number(max)) throw semPlano('Esse arquivo é maior do que o plano permite.');
    if (limites.limit_bytes != null && Number(plano.used_bytes ?? 0) + tamanho > Number(limites.limit_bytes)) throw semPlano('O espaço do plano acabou.');
    if (noLocker) cabe(Number(plano.files ?? 0), 'max_files', 'arquivos no Locker');
  };

  /** Dentro do Locker, só o que é desta conta: o espaço do afiliado ou, na principal, o que não é de afiliado. */
  // deno-lint-ignore no-explicit-any
  const meu = (consulta: any) => (afiliado ? consulta.eq('member_id', uid) : consulta.is('member_id', null));

  return {
    uid, afiliado, lista, listaParaVer, gravar, cabe, temParte, cabeArquivo,
    /** Onde os arquivos novos do Locker ficam: os do afiliado, numa pasta dele dentro da empresa (como a função locker). */
    prefixoDoLocker: empresa ? `${empresa}/m-${uid}/` : `${uid}/`,
    /** O que o plano tem, para o Muse explicar antes de tentar. */
    plano: {
      nome: nomeDoPlano, agenda: !!limites.agenda, crm: !!limites.crm,
      ...Object.fromEntries(Object.entries({ max_products: 'produtos', max_product_folders: 'pastas_de_produtos', max_shortcuts_per_kind: 'atalhos_de_cada_tipo', max_files: 'arquivos_no_locker', max_folders: 'pastas_no_locker' }).filter(([k]) => limites[k] != null).map(([k, nome]) => [`maximo_de_${nome}`, Number(limites[k])])),
    },
    porNaPasta: async (nome: string, produto: Dado) => {
      const soDaEmpresa = (await daEmpresa()).folders?.some(f => igual(f.name, nome));
      const r = await gravar('folders', pastas => {
        const pasta = pastas.find(f => igual(f.name, nome));
        if (!pasta && soDaEmpresa) throw new Aviso(`A pasta "${nome}" é da empresa, e só a conta principal põe produtos nela. Nada foi salvo: pergunte em qual pasta da própria pessoa salvar.`);
        const repetido = pasta?.products?.find((x: Dado) => igual(x.title, produto.title));
        if (repetido) throw new Aviso(`Já existe "${repetido.title}" nessa pasta. Pergunte se é outro produto e use um nome diferente.`);
        cabe(pastas.reduce((n, f) => n + (f.products?.length ?? 0), 0), 'max_products', 'produtos');
        if (!pasta) cabe(pastas.length, 'max_product_folders', 'pasta de produtos');
        const base = pasta ?? { id: `folder-${Date.now()}`, name: nome.trim(), products: [] };
        return { item: { ...base, products: [...(base.products ?? []), produto] } };
      });
      // A equipe só recebe o aviso mais tarde se isto falhar: o produto já está salvo
      await a.banco.rpc('muse_avisar_equipe', { uid }).then((x: Dado) => x.error && console.error('avisar equipe', x.error.message));
      return r.item;
    },
    /** Só as pastas onde esta conta grava: na conta principal, as dos afiliados ficam de fora. */
    pastasDoLocker: async () => certo<Dado[]>(await meu(a.banco.from('locker_folders').select('id, name, parent_id').eq('user_id', dono)).is('trashed_at', null)),
    /** Tudo o que a pessoa vê no Locker: o dela e, no afiliado, o que a empresa não escondeu da equipe. */
    lockerParaVer: async (): Promise<{ pastas: Dado[]; arquivos: Dado[] }> => {
      const arquivos = () => a.banco.from('locker_files').select('id, name, kind, folder_id, team_hidden').eq('user_id', dono).is('trashed_at', null).order('created_at', { ascending: false }).limit(500);
      const pastas = () => a.banco.from('locker_folders').select('id, name, parent_id, team_hidden').eq('user_id', dono).is('trashed_at', null);
      const [minhasPastas, meusArquivos] = await Promise.all([meu(pastas()), meu(arquivos())]).then(r => r.map(x => certo<Dado[]>(x)));
      if (!empresa) return { pastas: minhasPastas, arquivos: meusArquivos };
      if (parada) return { pastas: [], arquivos: [] };
      const [todas, todos] = await Promise.all([pastas().is('member_id', null), arquivos().is('member_id', null)]).then(r => r.map(x => certo<Dado[]>(x)));
      const porId = new Map(todas.map(f => [f.id, f]));
      // Aparece só se ela e todas as pastas acima estão à vista da equipe; na dúvida, fica de fora
      const aVista = (id: string | null, passos = 0): boolean => {
        if (!id) return true;
        const f = porId.get(id);
        return !!f && !f.team_hidden && passos < 50 && aVista(f.parent_id, passos + 1);
      };
      const marca = (x: Dado) => ({ ...x, da_empresa: true });
      return {
        pastas: [...minhasPastas, ...todas.filter(f => aVista(f.id)).map(marca)],
        arquivos: [...meusArquivos, ...todos.filter(f => !f.team_hidden && aVista(f.folder_id)).map(marca)],
      };
    },
    /** Na conta principal nasce "só para mim" (quem abre para a equipe é a pessoa, no app); no afiliado, no espaço dele. */
    incluirNoLocker: async (tabela: 'locker_folders' | 'locker_files', linha: Dado) => {
      const { error } = await a.banco.from(tabela).insert({ ...linha, user_id: dono, ...(afiliado ? { member_id: uid } : { team_hidden: true }) });
      if (error) {
        if (/plan_limit/.test(error.message)) throw semPlano(`O plano ${nomeDoPlano} não permite mais ${tabela === 'locker_folders' ? 'pastas' : 'arquivos'} no Locker.`);
        throw new Error(`locker: ${error.message}`);
      }
    },
    tirarPastaVazia: async (id: string) => certo(await a.banco.from('locker_folders').delete().eq('id', id).eq('user_id', dono)),
    registrarMidia: async (object_key: string, size_bytes: number) => certo(await a.banco.from('media_files').upsert({ object_key, user_id: uid, size_bytes })),
  };
}
