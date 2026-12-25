/**
 * Persistência local (offline-first) com MMKV.
 *
 * Conta nova começa zerada: nenhum produto, atalho, agenda ou cliente de
 * exemplo. Os exemplos gravados por versões antigas são removidos uma vez
 * (ver purgeLegacyDemoData no fim do arquivo).
 */
import { MMKV } from 'react-native-mmkv';
import { isSegmentId } from '../segments/segments';
import { isLang } from '../i18n';
import { isMarketId } from '../i18n/markets';
import { mergeOrder, numbered, orderAgenda, orderLeads, positionedFirst } from './order';
import type {
  AudioShortcut,
  CompanyShared,
  CRMLead,
  FileFolder,
  FilesData,
  KeyboardData,
  KeyboardPerf,
  LinkShortcut,
  MenuTab,
  MediaItem,
  Product,
  ProductFolder,
  SavedFile,
  ScheduleItem,
  SegmentId,
  SellerProfile,
  ShortcutsData,
  TeamSection,
  TextShortcut,
  ThemePreference,
  TriedVideo,
} from '../types';

export const storage = new MMKV({ id: 'corretor-keyboard' });

// As chaves não mudam: os dados já salvos no aparelho continuam valendo
const KEYS = {
  seller: 'broker.profile',
  folders: 'products.folders',
  /**
   * Funcionário de uma conta empresa: as pastas de produtos da empresa, como vieram
   * da nuvem (src/company/companyCatalog.ts). Só para ver e enviar; não vão na cópia
   * da conta dele nem contam no limite do plano.
   */
  companyFolders: 'company.products',
  /** Funcionário: atalhos, compromissos e clientes que a conta principal marcou para a equipe. */
  companyShared: 'company.shared',
  /** Conta principal: em quais partes o que ela cria já nasce visível para a equipe. */
  teamDefaults: 'user.teamDefaults',
  shortcuts: 'user.shortcuts',
  agenda: 'user.agenda',
  crm: 'user.crm',
  /** Etiquetas criadas sem estar em nenhum cliente ainda (botão "Etiqueta" em Clientes). */
  crmTags: 'user.crmTags',
  /** Etiquetas da Agenda criadas pela pessoa ("Médico"), além de Reunião e Tarefa. */
  agendaTags: 'user.agendaTags',
  /** Mensagem de retorno escolhida pela pessoa (vazio = a padrão do ramo). */
  followUp: 'user.followUp',
  /** Ícones da barra de baixo do app, escolhidos pela pessoa (Início › Personalizar a barra). */
  dock: 'user.dock',
  files: 'user.files',
  theme: 'user.theme',
  authToken: 'auth.token',
  googleToken: 'auth.googleToken',
  /** Renovação do acesso ao Google Agenda (o token de acesso expira em ~1 h). */
  googleRefresh: 'auth.googleRefresh',
  googleExpiry: 'auth.googleExpiry',
  /** Conta dona dos dados deste aparelho (outra conta entrando = começa do zero). */
  userId: 'auth.userId',
  tutorialSeen: 'app.tutorialSeen',
  /** Passos do "Primeiros passos" que o app não consegue detectar sozinho. */
  stepsDone: 'app.stepsDone',
  legacyDemoPurged: 'app.legacyDemoPurged',
  /** Ordem dos botões do menu do teclado (segurar e arrastar). */
  menuOrder: 'keyboard.menuOrder',
  /**
   * Última vez que o teclado KEYCON abriu (ms). No iPhone é o único jeito de o app
   * saber que o teclado está ativo: o teclado só alcança este armazenamento
   * (compartilhado pelo App Group) com o Acesso Total ligado.
   */
  keyboardSeenAt: 'keyboard.seenAt',
  /** Memória e resposta das teclas medidas pelo teclado do iPhone (src/keyboard/utils/keyboardPerf.ts). */
  keyboardPerf: 'keyboard.perf',
  /** iPhone: "Teclado novo" (teclas em UIKit). Do aparelho, ligado por padrão. */
  nativeKeysTest: 'keyboard.nativeKeysTest',
  /** iPhone: a pessoa marcou "Não avisar novamente" no cartão de colar a foto/arquivo. */
  pasteHintOff: 'keyboard.pasteHintOff',
  /** iPhone: preparo dos vídeos do Locker para o teclado (src/native/videoWarmup.ts). */
  triedVideos: 'smartVideo.tried',
  videosClearedAt: 'smartVideo.clearedAt',
} as const;

/** Ordem padrão do menu do teclado. */
/** Os atalhos mudaram neste processo (pela pessoa ou pela cópia da nuvem). */
export function onShortcutsChange(cb: () => void): () => void {
  const sub = storage.addOnValueChangedListener(key => (key === KEYS.shortcuts || key === KEYS.companyShared) && cb());
  return () => sub.remove();
}

/** Funcionário: mudou o que a conta principal mostra para a equipe. */
export function onCompanySharedChange(cb: () => void): () => void {
  const sub = storage.addOnValueChangedListener(key => key === KEYS.companyShared && cb());
  return () => sub.remove();
}

export const DEFAULT_MENU_ORDER: MenuTab[] = ['files', 'products', 'shortcuts', 'agenda', 'crm', 'more'];

/** Chaves do teclado que são da conta (fora as Configurações do teclado, que têm prefixo próprio). */
export const KEYBOARD_ACCOUNT_KEYS = {
  menuOrder: KEYS.menuOrder,
  recentEmojis: 'keyboard.recentEmojis',
} as const;

/** Prefixos das Configurações do teclado e do dicionário (src/keyboard/keyboardSettings.ts). */
const KEYBOARD_SETTING_PREFIXES = ['typing.userWords.', 'keyboard.'];
/** Do aparelho, não da conta: não sai ao trocar de conta. */
const DEVICE_KEYBOARD_KEYS: string[] = [KEYS.keyboardSeenAt, KEYS.keyboardPerf, KEYS.nativeKeysTest];

/** Dados do usuário (apagados ao criar conta ou ao trocar de conta). */
const USER_DATA_KEYS = [
  KEYS.seller,
  KEYS.folders,
  KEYS.companyFolders,
  KEYS.companyShared,
  KEYS.teamDefaults,
  KEYS.shortcuts,
  KEYS.agenda,
  KEYS.crm,
  KEYS.crmTags,
  KEYS.agendaTags,
  KEYS.followUp,
  KEYS.dock,
  KEYS.files,
  KEYS.tutorialSeen,
  KEYS.stepsDone,
  // Fila do Locker (src/files/locker.ts): mudanças de uma conta não podem subir para outra
  'locker.pending',
  // Controle da cópia na nuvem (src/sync/cloudBackup.ts): datas e exclusões de cada item
  'backup.meta',
  KEYS.triedVideos,
  KEYS.videosClearedAt,
];

/** Dados que têm cópia na nuvem (src/sync/cloudBackup.ts): mudou um deles, a cópia sobe. */
export const BACKED_UP_KEYS: readonly string[] = [KEYS.folders, KEYS.shortcuts, KEYS.agenda, KEYS.crm, KEYS.crmTags, KEYS.agendaTags, KEYS.followUp, KEYS.dock, KEYS.teamDefaults];

const DEFAULT_THEME: ThemePreference = 'dark';
const EMPTY_SELLER: SellerProfile = { name: '', business: '', phone: '', segment: 'general', language: 'en', market: 'US_EN' };
const EMPTY_SHORTCUTS: ShortcutsData = { texts: [], audios: [], links: [] };
const EMPTY_SHARED: CompanyShared = { ...EMPTY_SHORTCUTS, agenda: [], crm: [] };
const EMPTY_FILES: FilesData = { folders: [], files: [] };

function getJSON<T>(key: string, fallback: T): T {
  const raw = storage.getString(key);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

function setJSON<T>(key: string, value: T): void {
  storage.set(key, JSON.stringify(value));
}

/** Perfil salvo por versões antigas: agency → business; sem ramo = geral. */
type StoredSeller = Partial<SellerProfile> & { agency?: string };

/** Pasta salva pela versão antiga: neighborhood → description. */
type StoredFolder = ProductFolder & { neighborhood?: string };

function readSeller(): SellerProfile {
  const s = getJSON<StoredSeller>(KEYS.seller, EMPTY_SELLER);
  return {
    name: s.name ?? '',
    business: s.business ?? s.agency ?? '',
    phone: s.phone ?? '',
    segment: isSegmentId(s.segment) ? s.segment : 'general',
    // Perfis de antes dos idiomas: português, Brasil
    language: isLang(s.language) ? s.language : 'pt',
    market: isMarketId(s.market) ? s.market : 'BR',
    country: s.country,
    currency: s.currency,
    targetAudience: s.targetAudience,
    // Foto de perfil (topo do app e página do link das pastas)
    avatarUrl: typeof s.avatarUrl === 'string' && s.avatarUrl ? s.avatarUrl : undefined,
  };
}

/**
 * Os itens da empresa entram na tela com id próprio ("co:..."): nunca se confundem com os
 * da pessoa, então editar, excluir e arrastar (sempre pelo id) não os alcança.
 */
const COMPANY_ID = 'co:';
const fromCompanyItem = <T extends { id: string }>(x: T): T => ({ ...x, id: COMPANY_ID + x.id, fromCompany: true });
const validAgenda = (list: ScheduleItem[]): ScheduleItem[] =>
  list
    .filter(a => a && typeof a.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.date))
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
const isOwn = (x: { fromCompany?: boolean }) => !x.fromCompany;

/** Guarda a marca da equipe só quando ligada (sem o campo = privado). */
function withTeam<T extends { team?: boolean }>(item: T, previous: T | undefined, bornShared: boolean): T {
  const { team: _team, ...rest } = item;
  const on = item.team ?? (previous ? previous.team === true : bornShared);
  return (on ? { ...rest, team: true } : rest) as T;
}

export const Repo = {
  getSeller: readSeller,
  setSeller: (s: SellerProfile) => setJSON(KEYS.seller, s),

  getSegment: (): SegmentId => readSeller().segment,

  getFolders: (): ProductFolder[] => {
    const list = getJSON<StoredFolder[]>(KEYS.folders, []);
    if (!Array.isArray(list)) return [];
    return positionedFirst(
      list.map(({ neighborhood, ...f }) => ({
        ...f,
        description: f.description ?? neighborhood,
      })),
    );
  },
  setFolders: (f: ProductFolder[]) => setJSON(KEYS.folders, f),

  /** Funcionário: as pastas de produtos da empresa (marcadas fromCompany). */
  getCompanyFolders: (): ProductFolder[] => {
    const list = getJSON<ProductFolder[]>(KEYS.companyFolders, []);
    if (!Array.isArray(list)) return [];
    return positionedFirst(list.filter(f => f && typeof f.id === 'string' && Array.isArray(f.products))).map(f => ({ ...f, fromCompany: true }));
  },
  setCompanyFolders: (f: ProductFolder[]) => (f.length ? setJSON(KEYS.companyFolders, f) : storage.delete(KEYS.companyFolders)),

  /**
   * O que a pessoa vê e envia: as pastas da empresa (funcionário) e depois as dela.
   * Editar, contar no plano e a cópia na nuvem usam só getFolders.
   */
  getCatalog(): ProductFolder[] {
    const company = this.getCompanyFolders();
    if (!company.length) return this.getFolders();
    const own = this.getFolders().filter(f => !company.some(c => c.id === f.id));
    return [...company, ...own];
  },

  /** Funcionário: o que a conta principal marcou para a equipe, como veio da nuvem. */
  getCompanyShared: (): CompanyShared => {
    const s = getJSON<Partial<CompanyShared>>(KEYS.companyShared, EMPTY_SHARED);
    const list = <T extends { id: string }>(x: T[] | undefined): T[] =>
      Array.isArray(x) ? x.filter(i => i && typeof i.id === 'string').map(fromCompanyItem) : [];
    return {
      texts: positionedFirst(list(s?.texts)),
      audios: positionedFirst(list(s?.audios)),
      links: positionedFirst(list(s?.links).filter(l => l.url)),
      // Sem a posição da empresa: a agenda segue o horário e a lista de clientes, a ordem de quem usa
      agenda: list(s?.agenda).map(({ position: _p, ...a }) => (a.clientId ? { ...a, clientId: COMPANY_ID + a.clientId } : a)),
      crm: list(s?.crm).map(({ position: _p, ...l }) => l),
    };
  },
  hasCompanyShared: () => storage.contains(KEYS.companyShared),
  setCompanyShared: (s: CompanyShared | null) => {
    if (s) setJSON(KEYS.companyShared, s);
    else if (storage.contains(KEYS.companyShared)) storage.delete(KEYS.companyShared);
  },

  /** Conta principal: o que ela cria em cada parte já nasce visível para a equipe? (padrão: não) */
  getTeamDefaults: (): TeamSection[] => {
    const list = getJSON<unknown>(KEYS.teamDefaults, []);
    return (['shortcuts', 'agenda', 'crm'] as const).filter(s => Array.isArray(list) && list.includes(s));
  },
  setTeamDefaults: (sections: TeamSection[]) => {
    if (sections.length) setJSON(KEYS.teamDefaults, sections);
    else storage.delete(KEYS.teamDefaults);
  },

  /** Conta principal: mostra para a equipe (ou deixa privado) tudo de uma parte, e o que vier depois. */
  shareSection(section: TeamSection, on: boolean): void {
    const all = <T extends { team?: boolean }>(list: T[]): T[] => list.map(x => withTeam({ ...x, team: on }, undefined, false));
    if (section === 'shortcuts') {
      const sc = this.getShortcuts();
      this.setShortcuts({ texts: all(sc.texts), audios: all(sc.audios), links: all(sc.links) });
    } else if (section === 'agenda') this.setAgenda(all(this.getAgenda()));
    else this.setCRM(all(this.getCRM()));
    this.setTeamDefaults([...this.getTeamDefaults().filter(s => s !== section), ...(on ? [section] : [])]);
  },

  /** O que a pessoa vê e envia: os da empresa (funcionário) e depois os dela. Editar usa só os dela. */
  getAllShortcuts(): ShortcutsData {
    const own = this.getShortcuts();
    const c = this.getCompanyShared();
    return { texts: [...c.texts, ...own.texts], audios: [...c.audios, ...own.audios], links: [...c.links, ...own.links] };
  },
  getAllAgenda(): ScheduleItem[] {
    const c = this.getCompanyShared().agenda;
    return c.length ? validAgenda([...c, ...this.getAgenda()]) : this.getAgenda();
  },
  getAllCRM(): CRMLead[] {
    return [...this.getCompanyShared().crm, ...this.getCRM()];
  },

  getShortcuts: (): ShortcutsData => {
    const sc = getJSON<ShortcutsData>(KEYS.shortcuts, EMPTY_SHORTCUTS);
    return {
      texts: Array.isArray(sc?.texts) ? positionedFirst(sc.texts) : [],
      audios: Array.isArray(sc?.audios) ? positionedFirst(sc.audios) : [],
      // Atalhos salvos antes dos links não têm a lista
      links: Array.isArray(sc?.links) ? positionedFirst(sc.links.filter(l => l && l.id && l.url)) : [],
    };
  },
  setShortcuts: (s: ShortcutsData) => setJSON(KEYS.shortcuts, s),

  /** Compromissos válidos, em ordem de dia e hora (sem hora = antes, o dia todo). */
  getAgenda: (): ScheduleItem[] => {
    const list = getJSON<ScheduleItem[]>(KEYS.agenda, []);
    return Array.isArray(list) ? validAgenda(list) : [];
  },
  setAgenda: (a: ScheduleItem[]) => setJSON(KEYS.agenda, a),

  getCRM: (): CRMLead[] => {
    const list = getJSON<CRMLead[]>(KEYS.crm, []);
    return Array.isArray(list) ? list : [];
  },
  setCRM: (c: CRMLead[]) => setJSON(KEYS.crm, c),

  getCrmTags: (): string[] => {
    const list = getJSON<string[]>(KEYS.crmTags, []);
    return Array.isArray(list) ? list.filter(x => typeof x === 'string' && x.trim()) : [];
  },
  setCrmTags: (tags: string[]) => setJSON(KEYS.crmTags, tags),

  /** Cria a etiqueta (sem repetir maiúscula/minúscula). */
  addCrmTag(tag: string): void {
    const list = this.getCrmTags();
    if (!list.some(x => x.toLowerCase() === tag.toLowerCase())) this.setCrmTags([...list, tag]);
  },

  /** Exclui a etiqueta da lista e de todos os clientes. */
  deleteCrmTag(tag: string): void {
    const key = tag.toLowerCase();
    this.setCrmTags(this.getCrmTags().filter(x => x.toLowerCase() !== key));
    this.setCRM(
      this.getCRM().map(l => (l.tags?.some(x => x.toLowerCase() === key) ? { ...l, tags: l.tags.filter(x => x.toLowerCase() !== key) } : l)),
    );
  },

  getAgendaTags: (): string[] => {
    const list = getJSON<string[]>(KEYS.agendaTags, []);
    return Array.isArray(list) ? list.filter(x => typeof x === 'string' && x.trim()) : [];
  },
  setAgendaTags: (tags: string[]) => setJSON(KEYS.agendaTags, tags),
  /** Cria a etiqueta da Agenda; já existe (sem ligar para maiúscula): devolve a que existe. */
  addAgendaTag(tag: string): string {
    const list = this.getAgendaTags();
    const same = list.find(x => x.toLowerCase() === tag.toLowerCase());
    if (!same) this.setAgendaTags([...list, tag]);
    return same ?? tag;
  },
  /** Tira a etiqueta da lista de escolha (os compromissos que já a usam continuam com ela). */
  deleteAgendaTag(tag: string): void {
    this.setAgendaTags(this.getAgendaTags().filter(x => x.toLowerCase() !== tag.toLowerCase()));
  },

  /** Mensagem de retorno do CRM ("" = usar a padrão do ramo). */
  getFollowUpTemplate: (): string => storage.getString(KEYS.followUp) ?? '',
  setFollowUpTemplate: (text: string) => {
    if (text.trim()) storage.set(KEYS.followUp, text);
    else storage.delete(KEYS.followUp);
  },

  /** Barra de baixo do app (null = a padrão). Os ids ficam em src/app/homeApps.ts. */
  getDock: (): string[] | null => {
    const ids = getJSON<unknown>(KEYS.dock, null);
    return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string') : null;
  },
  setDock: (ids: string[] | null) => {
    if (ids) storage.set(KEYS.dock, JSON.stringify(ids));
    else storage.delete(KEYS.dock);
  },

  getFiles: (): FilesData => {
    const data = getJSON<FilesData>(KEYS.files, EMPTY_FILES);
    return {
      folders: Array.isArray(data?.folders) ? data.folders.filter(f => f && f.id) : [],
      files: Array.isArray(data?.files) ? data.files.filter(f => f && f.id && f.url) : [],
    };
  },
  setFiles: (f: FilesData) => setJSON(KEYS.files, f),

  /** Ordem salva; botões novos (de versões futuras) entram no fim, os que saíram somem. */
  getMenuOrder: (): MenuTab[] => {
    const saved = getJSON<string[]>(KEYS.menuOrder, []);
    const known = (Array.isArray(saved) ? saved : []).filter((k): k is MenuTab => DEFAULT_MENU_ORDER.includes(k as MenuTab));
    const unique = [...new Set(known)];
    return [...unique, ...DEFAULT_MENU_ORDER.filter(k => !unique.includes(k))];
  },
  setMenuOrder: (order: MenuTab[]) => setJSON(KEYS.menuOrder, order),

  getTheme: (): ThemePreference => (storage.getString(KEYS.theme) as ThemePreference) || DEFAULT_THEME,
  setTheme: (t: ThemePreference) => storage.set(KEYS.theme, t),

  getAuthToken: (): string | undefined => storage.getString(KEYS.authToken),
  /** O teclado usa o mesmo armazenamento do app: logado no app = logado no teclado. */
  isLoggedIn: (): boolean => !!storage.getString(KEYS.authToken),
  setAuthToken: (t: string) => storage.set(KEYS.authToken, t),
  getGoogleAccessToken: (): string | undefined => storage.getString(KEYS.googleToken),
  /** Guarda o acesso do Google; sem prazo informado, vale ~1 h (padrão do Google). */
  setGoogleAccessToken: (t: string, expiresInSec = 3600) => {
    storage.set(KEYS.googleToken, t);
    storage.set(KEYS.googleExpiry, Date.now() + expiresInSec * 1000);
  },
  getGoogleExpiry: (): number => storage.getNumber(KEYS.googleExpiry) ?? 0,
  getGoogleRefreshToken: (): string | undefined => storage.getString(KEYS.googleRefresh),
  setGoogleRefreshToken: (t: string) => storage.set(KEYS.googleRefresh, t),
  clearGoogleAccessToken: () => {
    storage.delete(KEYS.googleToken);
    storage.delete(KEYS.googleRefresh);
    storage.delete(KEYS.googleExpiry);
  },
  /** Links de reunião no Google Meet vêm liberados com o login da conta Google. */
  hasGoogleMeetAccess: (): boolean => !!(storage.getString(KEYS.googleToken) || storage.getString(KEYS.googleRefresh)),
  clearAuth: () => {
    storage.delete(KEYS.authToken);
    storage.delete(KEYS.googleToken);
    storage.delete(KEYS.googleRefresh);
    storage.delete(KEYS.googleExpiry);
  },

  getUserId: (): string | undefined => storage.getString(KEYS.userId),
  setUserId: (id: string) => storage.set(KEYS.userId, id),

  /** Apaga perfil, catálogo, atalhos, agenda, CRM e o progresso do tutorial. */
  clearUserData(): void {
    for (const key of USER_DATA_KEYS) storage.delete(key);
    // Dicionário e ajustes do teclado são da conta (voltam pela cópia na nuvem)
    for (const key of storage.getAllKeys()) {
      if (KEYBOARD_SETTING_PREFIXES.some(p => key.startsWith(p)) && !DEVICE_KEYBOARD_KEYS.includes(key)) storage.delete(key);
    }
  },

  /** O teclado abriu: grava a hora (o app usa para saber que ele está ativo). */
  markKeyboardSeen: () => storage.set(KEYS.keyboardSeenAt, Date.now()),
  /** O que o teclado do iPhone mediu (null = ainda não mediu, ou Android). */
  getKeyboardPerf: (): KeyboardPerf | null => getJSON<KeyboardPerf | null>(KEYS.keyboardPerf, null),
  setKeyboardPerf: (p: KeyboardPerf) => setJSON(KEYS.keyboardPerf, p),
  /** iPhone: o "Teclado novo" (teclas em UIKit) está ligado neste aparelho? Só desliga quem pediu. */
  getNativeKeysTest: () => storage.getBoolean(KEYS.nativeKeysTest) !== false,
  setNativeKeysTest: (on: boolean) => storage.set(KEYS.nativeKeysTest, on),
  getKeyboardSeenAt: (): number => storage.getNumber(KEYS.keyboardSeenAt) ?? 0,

  /** iPhone: vídeos do Locker que o app já tentou preparar (o endereço sem a assinatura → como foi). */
  getTriedVideos: (): Record<string, TriedVideo> => getJSON<Record<string, TriedVideo>>(KEYS.triedVideos, {}),
  setTriedVideos: (tried: Record<string, TriedVideo>) => setJSON(KEYS.triedVideos, tried),
  /** iPhone: "Apagar vídeos prontos" (data ISO; vazio = nunca). Os de antes não são preparados de novo sozinhos. */
  getVideosClearedAt: (): string => storage.getString(KEYS.videosClearedAt) ?? '',
  setVideosClearedAt: (at: string) => storage.set(KEYS.videosClearedAt, at),

  isPasteHintOff: (): boolean => storage.getBoolean(KEYS.pasteHintOff) === true,
  setPasteHintOff: (off: boolean) => storage.set(KEYS.pasteHintOff, off),

  isTutorialSeen: (): boolean => storage.getBoolean(KEYS.tutorialSeen) === true,
  setTutorialSeen: () => storage.set(KEYS.tutorialSeen, true),

  getStepsDone: (): string[] => getJSON<string[]>(KEYS.stepsDone, []),
  markStepDone(step: string): void {
    const done = this.getStepsDone();
    if (!done.includes(step)) setJSON(KEYS.stepsDone, [...done, step]);
  },

  // ── CRM e agenda: o app e o teclado gravam no mesmo lugar ────────────

  /** Cria ou atualiza o cliente (pelo id). */
  saveLead(lead: CRMLead): void {
    // Da empresa: só para ver
    if (!isOwn(lead)) return;
    const list = this.getCRM();
    const previous = list.find(l => l.id === lead.id);
    // Os cadastros montam o cliente do zero: a ordem escolhida arrastando continua
    const saved = withTeam({ ...lead, position: lead.position ?? previous?.position }, previous, this.getTeamDefaults().includes('crm'));
    this.setCRM(previous ? list.map(l => (l.id === lead.id ? saved : l)) : [saved, ...list]);
  },

  /** Exclui o cliente e solta os compromissos ligados a ele (eles continuam na agenda). */
  deleteLead(id: string): void {
    this.setCRM(this.getCRM().filter(l => l.id !== id));
    this.setAgenda(this.getAgenda().map(a => (a.clientId === id ? { ...a, clientId: undefined } : a)));
  },

  /** Cria ou atualiza o compromisso (pelo id). */
  saveAgendaItem(item: ScheduleItem): void {
    if (!isOwn(item)) return;
    const list = this.getAgenda();
    const previous = list.find(a => a.id === item.id);
    // Mesmo dia e hora: fica onde a pessoa arrastou. Mudou o dia ou a hora: volta para o lugar da data
    const same = !!previous && previous.date === item.date && (previous.time ?? '') === (item.time ?? '');
    const saved = withTeam(
      { ...item, position: same ? item.position ?? previous.position : undefined },
      previous,
      this.getTeamDefaults().includes('agenda'),
    );
    this.setAgenda(previous ? list.map(a => (a.id === item.id ? saved : a)) : [...list, saved]);
  },

  deleteAgendaItem(id: string): void {
    this.setAgenda(this.getAgenda().filter(a => a.id !== id));
  },

  // ── Ordem escolhida arrastando (src/storage/order.ts) ────────────────
  // Recebem só a parte que estava na tela (uma etapa, um mês...): o resto fica no lugar

  reorderFolders(list: ProductFolder[]): void {
    this.setFolders(numbered(mergeOrder(this.getFolders(), list)));
  },

  /** Produtos dentro da pasta: a ordem é a da própria lista da pasta. */
  reorderProducts(folderId: string, list: Product[]): void {
    this.setFolders(this.getFolders().map(f => (f.id === folderId ? { ...f, products: mergeOrder(f.products, list) } : f)));
  },

  reorderShortcuts(field: keyof ShortcutsData, list: ShortcutsData[keyof ShortcutsData]): void {
    const sc = this.getShortcuts();
    this.setShortcuts({ ...sc, [field]: numbered(mergeOrder<{ id: string; position?: number }>(sc[field], (list as TextShortcut[]).filter(isOwn))) });
  },

  reorderAgenda(list: ScheduleItem[]): void {
    this.setAgenda(numbered(mergeOrder(orderAgenda(this.getAgenda()), list.filter(isOwn))));
  },

  reorderLeads(list: CRMLead[]): void {
    this.setCRM(numbered(mergeOrder(orderLeads(this.getCRM()), list.filter(isOwn))));
  },

  // ── Arquivos: o app e o teclado gravam no mesmo lugar ────────────────

  /** Cria ou atualiza a pasta (pelo id). */
  saveFileFolder(folder: FileFolder): void {
    const data = this.getFiles();
    const exists = data.folders.some(f => f.id === folder.id);
    this.setFiles({ ...data, folders: exists ? data.folders.map(f => (f.id === folder.id ? folder : f)) : [...data.folders, folder] });
  },

  /**
   * Exclui a pasta com as subpastas e os arquivos de dentro. Devolve os
   * arquivos excluídos (para apagar da nuvem os que foram enviados).
   */
  deleteFileFolder(folderId: string): SavedFile[] {
    const data = this.getFiles();
    const doomed = new Set([folderId]);
    // Subpastas de qualquer nível
    let grew = true;
    while (grew) {
      grew = false;
      for (const f of data.folders) {
        if (f.parentId && doomed.has(f.parentId) && !doomed.has(f.id)) {
          doomed.add(f.id);
          grew = true;
        }
      }
    }
    const removed = data.files.filter(f => f.folderId && doomed.has(f.folderId));
    this.setFiles({
      folders: data.folders.filter(f => !doomed.has(f.id)),
      files: data.files.filter(f => !(f.folderId && doomed.has(f.folderId))),
    });
    return removed;
  },

  /** Cria ou atualiza o arquivo (pelo id): renomear e mover também passam aqui. */
  saveFile(file: SavedFile): void {
    const data = this.getFiles();
    const exists = data.files.some(f => f.id === file.id);
    this.setFiles({ ...data, files: exists ? data.files.map(f => (f.id === file.id ? file : f)) : [...data.files, file] });
  },

  deleteFile(id: string): void {
    const data = this.getFiles();
    this.setFiles({ ...data, files: data.files.filter(f => f.id !== id) });
  },

  addFolder(folder: ProductFolder): void {
    const folders = this.getFolders();
    this.setFolders([...folders, folder]);
  },

  /** Atualiza nome e descrição da pasta (os produtos dentro dela são mantidos). */
  updateFolder(folderId: string, changes: Pick<ProductFolder, 'name' | 'description'>): void {
    this.setFolders(this.getFolders().map(f => (f.id === folderId ? { ...f, ...changes } : f)));
  },

  /** Exclui a pasta e todos os produtos dela. */
  deleteFolder(folderId: string): void {
    this.setFolders(this.getFolders().filter(f => f.id !== folderId));
  },

  addProduct(folderId: string, product: Product): void {
    const folders = this.getFolders().map(f => {
      if (f.id === folderId) {
        return { ...f, products: [...f.products, product] };
      }
      return f;
    });
    this.setFolders(folders);
  },

  /** Aplica uma alteração em um produto específico de uma pasta. */
  mapProduct(folderId: string, productId: string, fn: (p: Product) => Product): void {
    const folders = this.getFolders().map(f => {
      if (f.id !== folderId) return f;
      return { ...f, products: f.products.map(p => (p.id === productId ? fn(p) : p)) };
    });
    this.setFolders(folders);
  },

  updateProduct(folderId: string, product: Product): void {
    this.mapProduct(folderId, product.id, () => product);
  },

  deleteProduct(folderId: string, productId: string): void {
    const folders = this.getFolders().map(f =>
      f.id === folderId ? { ...f, products: f.products.filter(p => p.id !== productId) } : f,
    );
    this.setFolders(folders);
  },

  /** Adiciona um link de foto ou vídeo ao produto (conforme media.type). */
  addMedia(folderId: string, productId: string, media: MediaItem): void {
    this.mapProduct(folderId, productId, p =>
      media.type === 'image'
        ? { ...p, photos: [...p.photos, media] }
        : { ...p, videos: [...p.videos, media] },
    );
  },

  deleteMedia(folderId: string, productId: string, mediaId: string): void {
    this.mapProduct(folderId, productId, p => ({
      ...p,
      photos: p.photos.filter(m => m.id !== mediaId),
      videos: p.videos.filter(m => m.id !== mediaId),
    }));
  },

  addTextShortcut(shortcut: TextShortcut): void {
    const sc = this.getShortcuts();
    this.setShortcuts({
      ...sc,
      texts: [...sc.texts, withTeam(shortcut, undefined, this.getTeamDefaults().includes('shortcuts'))],
    });
  },

  updateTextShortcut(shortcut: TextShortcut): void {
    const sc = this.getShortcuts();
    this.setShortcuts({
      ...sc,
      texts: sc.texts.map(t => (t.id === shortcut.id ? withTeam({ ...shortcut, position: t.position }, t, false) : t)),
    });
  },

  deleteTextShortcut(id: string): void {
    const sc = this.getShortcuts();
    this.setShortcuts({ ...sc, texts: sc.texts.filter(t => t.id !== id) });
  },

  addAudioShortcut(shortcut: AudioShortcut): void {
    const sc = this.getShortcuts();
    this.setShortcuts({
      ...sc,
      audios: [...sc.audios, withTeam(shortcut, undefined, this.getTeamDefaults().includes('shortcuts'))],
    });
  },

  updateAudioShortcut(shortcut: AudioShortcut): void {
    const sc = this.getShortcuts();
    this.setShortcuts({
      ...sc,
      audios: sc.audios.map(a => (a.id === shortcut.id ? withTeam({ ...shortcut, position: a.position }, a, false) : a)),
    });
  },

  deleteAudioShortcut(id: string): void {
    const sc = this.getShortcuts();
    this.setShortcuts({ ...sc, audios: sc.audios.filter(a => a.id !== id) });
  },

  /** Cria ou atualiza o atalho de link (pelo id). */
  saveLinkShortcut(link: LinkShortcut): void {
    const sc = this.getShortcuts();
    const exists = sc.links.some(l => l.id === link.id);
    this.setShortcuts({
      ...sc,
      links: exists
        ? sc.links.map(l => (l.id === link.id ? withTeam({ ...link, position: l.position }, l, false) : l))
        : [...sc.links, withTeam(link, undefined, this.getTeamDefaults().includes('shortcuts'))],
    });
  },

  deleteLinkShortcut(id: string): void {
    const sc = this.getShortcuts();
    this.setShortcuts({ ...sc, links: sc.links.filter(l => l.id !== id) });
  },

  /**
   * Os dados do teclado como estão gravados (texto). Igual ao da última vez = nada
   * mudou: o teclado não precisa ler e redesenhar tudo de novo.
   */
  dataSignature(): string {
    return [KEYS.seller, KEYS.folders, KEYS.companyFolders, KEYS.companyShared, KEYS.shortcuts, KEYS.agenda, KEYS.crm, KEYS.files, KEYS.theme]
      .map(k => storage.getString(k) ?? '')
      .join('\u0000');
  },

  loadAll(): KeyboardData {
    return {
      seller: this.getSeller(),
      folders: this.getCatalog(),
      shortcuts: this.getAllShortcuts(),
      agenda: this.getAllAgenda(),
      crm: this.getAllCRM(),
      files: this.getFiles(),
      theme: this.getTheme(),
    };
  },
};

/**
 * Remove, uma única vez, os exemplos que versões anteriores gravavam no
 * aparelho. Itens criados pelo usuário têm ids com data e hora
 * ("folder-1730000000000"), então não são confundidos com estes. Uma pasta de
 * exemplo em que o usuário cadastrou algo continua, só sem os itens de exemplo.
 */
const LEGACY_DEMO_IDS = {
  folders: ['villa-bella', 'residencial-central', 'colecao-verao', 'acessorios'],
  products: ['vb-01', 'vb-02', 'rc-01', 'cv-01', 'cv-02', 'ac-01'],
  texts: ['t1', 't2', 't3', 't4'],
  audios: ['a1', 'a2'],
  agenda: ['ag-1', 'ag-2'],
  crm: ['crm-1', 'crm-2'],
};

function purgeLegacyDemoData(): void {
  if (storage.getBoolean(KEYS.legacyDemoPurged)) return;
  const drop = <T extends { id: string }>(list: T[], ids: string[]) => list.filter(x => !ids.includes(x.id));

  if (storage.contains(KEYS.folders)) {
    const folders = Repo.getFolders()
      .map(f => ({ ...f, products: drop(f.products, LEGACY_DEMO_IDS.products) }))
      .filter(f => !(LEGACY_DEMO_IDS.folders.includes(f.id) && f.products.length === 0));
    Repo.setFolders(folders);
  }
  if (storage.contains(KEYS.shortcuts)) {
    const sc = Repo.getShortcuts();
    Repo.setShortcuts({ ...sc, texts: drop(sc.texts, LEGACY_DEMO_IDS.texts), audios: drop(sc.audios, LEGACY_DEMO_IDS.audios) });
  }
  if (storage.contains(KEYS.agenda)) Repo.setAgenda(drop(Repo.getAgenda(), LEGACY_DEMO_IDS.agenda));
  if (storage.contains(KEYS.crm)) Repo.setCRM(drop(Repo.getCRM(), LEGACY_DEMO_IDS.crm));

  // Perfil de demonstração ("Ana Souza / Bella Store") gravado antes do login
  const seller = readSeller();
  if (seller.name === 'Ana Souza' && ['Bella Store', 'Prime Imóveis'].includes(seller.business)) {
    storage.delete(KEYS.seller);
  }
  storage.set(KEYS.legacyDemoPurged, true);
}

try {
  purgeLegacyDemoData();
} catch {
  // Limpeza é só conveniência: nunca impede o app ou o teclado de abrir
}
