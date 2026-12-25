/**
 * Modelos de domínio compartilhados entre App principal e Teclado.
 */

export interface MediaItem {
  id: string;
  type: 'image' | 'video';
  title: string;
  /** URL hospedada na nuvem (CDN / Cloud Storage - sem consumo de memória no aparelho). */
  url: string;
  thumbnailUrl?: string;
  duration?: string;
  /** Caminho no Storage quando o arquivo foi enviado pelo app (vazio = link externo). */
  storagePath?: string;
}

/**
 * Característica de um produto (ex.: "Quartos: 3", "Ano: 2022"). Os campos
 * sugeridos vêm do ramo; o rótulo fica gravado junto para a ficha continuar
 * certa mesmo se o usuário trocar de ramo depois.
 */
export interface ProductAttribute {
  key: string;
  label: string;
  value: string;
}

/** Qualquer produto ou serviço que o usuário vende. */
export interface Product {
  id: string;
  title: string;
  /** 0 = sem preço fixo ("Sob consulta"), quando o ramo permite. */
  price: number;
  shortDescription: string;
  attributes?: ProductAttribute[];
  /** Link da página do produto (loja, catálogo, Drive...). Vazio = sem link. */
  datasheetUrl: string;
  /** Texto que vai em negrito na linha de cima do link na mensagem (ex.: "Veja todas as fotos"). */
  linkLabel?: string;
  /** Link curto do KEYCON (keyconapp.com/l/<código>), feito para o `shortFor` (catalog/shortLinks.ts). */
  shortUrl?: string;
  /** O link para o qual o `shortUrl` foi feito: diferente do `datasheetUrl` = curto desatualizado. */
  shortFor?: string;
  photos: MediaItem[];
  videos: MediaItem[];
}

/** Pasta / categoria de produtos (ex.: "Linha Verão", "Acessórios"). */
export interface ProductFolder {
  id: string;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  name: string;
  /** Descrição curta da pasta (opcional). */
  description?: string;
  products: Product[];
  /** Pasta da empresa (conta funcionário): só para ver e enviar; quem muda é a empresa. */
  fromCompany?: boolean;
}

export interface TextShortcut {
  id: string;
  /**
   * Conta principal: a equipe vê este item (sem o campo = privado, só da pessoa).
   * Ver supabase/functions/_shared/teamShare.ts.
   */
  team?: boolean;
  /** Funcionário: veio da conta principal, só para ver e enviar (Repo.getAll...). */
  fromCompany?: boolean;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  title: string;
  text: string;
}

export interface AudioShortcut {
  id: string;
  /**
   * Conta principal: a equipe vê este item (sem o campo = privado, só da pessoa).
   * Ver supabase/functions/_shared/teamShare.ts.
   */
  team?: boolean;
  /** Funcionário: veio da conta principal, só para ver e enviar (Repo.getAll...). */
  fromCompany?: boolean;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  title: string;
  duration: string;
  audioUrl: string;
  transcript: string;
  /** Caminho no Storage quando o áudio foi gravado ou enviado pelo app. */
  storagePath?: string;
}

/** Link para envio rápido (site, catálogo, agenda online, Pix...). */
export interface LinkShortcut {
  id: string;
  /**
   * Conta principal: a equipe vê este item (sem o campo = privado, só da pessoa).
   * Ver supabase/functions/_shared/teamShare.ts.
   */
  team?: boolean;
  /** Funcionário: veio da conta principal, só para ver e enviar (Repo.getAll...). */
  fromCompany?: boolean;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  title: string;
  url: string;
  /** Texto que vai em negrito na linha de cima do link na mensagem (opcional). */
  message?: string;
  /** Link curto do KEYCON (keyconapp.com/l/<código>), feito para o `shortFor` (catalog/shortLinks.ts). */
  shortUrl?: string;
  /** O link para o qual o `shortUrl` foi feito. */
  shortFor?: string;
}

/** O que a conta principal marcou para a equipe, no aparelho do funcionário. */
export interface CompanyShared extends ShortcutsData {
  agenda: ScheduleItem[];
  crm: CRMLead[];
}

/** As partes do app que a conta principal pode mostrar para a equipe. */
export type TeamSection = 'shortcuts' | 'agenda' | 'crm';

export interface ShortcutsData {
  texts: TextShortcut[];
  audios: AudioShortcut[];
  links: LinkShortcut[];
}

/** Ramo do negócio, escolhido no cadastro (ver src/segments). */
export type SegmentId =
  | 'general'
  | 'real_estate'
  | 'insurance'
  | 'food'
  | 'legal'
  | 'retail'
  | 'beauty'
  | 'automotive';

export type CountryId =
  | 'US'
  | 'BR'
  | 'PT'
  | 'ES'
  | 'MX'
  | 'AR'
  | 'CO'
  | 'CL'
  | 'UK'
  | 'CA'
  | 'OTHER';

export type CurrencyId = 'USD' | 'BRL' | 'EUR' | 'GBP' | 'CAD' | 'MXN' | 'ARS' | 'COP' | 'CLP';

export type TargetAudienceId = 'brasileiros' | 'americanos' | 'mexicanos' | 'europeus';

/** Perfil de quem vende (usado nas mensagens prontas). */
export interface SellerProfile {
  name: string;
  /** Nome do negócio / loja / empresa. */
  business: string;
  phone: string;
  segment: SegmentId;
  /** Idioma do app e do teclado (ver src/i18n). */
  language: 'pt' | 'en' | 'es';
  /** Onde vende: moeda, formato dos números e idioma das mensagens ao cliente (src/i18n/markets). */
  market: 'BR' | 'US_EN' | 'US_ES' | 'US_PT' | 'PT' | 'ES' | 'MX' | 'AR' | 'CO' | 'CL' | 'UK' | 'CA';
  /** País onde opera/vende. */
  country?: CountryId;
  /** Moeda que vende. */
  currency?: CurrencyId;
  /** Para quem vende (público-alvo / clientes). */
  targetAudience?: TargetAudienceId;
  /** Foto de perfil: topo do app e página do link das pastas compartilhadas. */
  avatarUrl?: string;
}

export type SuggestionTone = 'cordial' | 'objetiva' | 'persuasiva';

export interface AISuggestion {
  id: string;
  tone: SuggestionTone;
  text: string;
  referencedProductIds?: string[];
}

export type ThemePreference = 'dark' | 'light' | 'system';

export type AgendaKind = 'meeting' | 'task';

/**
 * Quando avisar do compromisso: sem aviso, na hora, 15 min / 30 min / 1 h / 1 dia
 * antes, ou "custom" (dia e hora escolhidos em reminderAt).
 */
export type ReminderOption = 'none' | 'at' | '15m' | '30m' | '1h' | '1d' | 'custom';

/** Compromisso da agenda: reunião (com hora) ou tarefa. Mesmo dado no app e no teclado. */
export interface ScheduleItem {
  id: string;
  /**
   * Conta principal: a equipe vê este item (sem o campo = privado, só da pessoa).
   * Ver supabase/functions/_shared/teamShare.ts.
   */
  team?: boolean;
  /** Funcionário: veio da conta principal, só para ver e enviar (Repo.getAll...). */
  fromCompany?: boolean;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  kind: AgendaKind;
  /** Etiqueta própria ("Médico"): aparece no lugar do tipo, que fica 'task' para as versões antigas do app. */
  tag?: string;
  title: string;
  /** Dia no formato AAAA-MM-DD. */
  date: string;
  /** HH:MM; sem hora = o dia todo. */
  time?: string;
  /** Cliente do CRM ligado ao compromisso. */
  clientId?: string;
  clientName?: string;
  /** WhatsApp / Telefone do cliente. */
  clientPhone?: string;
  /** Assunto / observações do compromisso. */
  notes?: string;
  /** Mensagem para o cliente (escrita pela pessoa): vai no WhatsApp ao tocar em conversar. */
  message?: string;
  /** Link da reunião no Google Meet (ex.: https://meet.google.com/xxx-yyyy-zzz). */
  meetUrl?: string;
  /** Aviso (notificação). Sem o campo (compromissos antigos) = sem aviso. */
  reminder?: ReminderOption;
  /** Só com reminder = 'custom': "AAAA-MM-DD HH:MM" (no fuso do aparelho). */
  reminderAt?: string;
  done: boolean;
}

/** Cliente no funil de vendas (CRM). */
export interface CRMLead {
  id: string;
  /**
   * Conta principal: a equipe vê este item (sem o campo = privado, só da pessoa).
   * Ver supabase/functions/_shared/teamShare.ts.
   */
  team?: boolean;
  /** Funcionário: veio da conta principal, só para ver e enviar (Repo.getAll...). */
  fromCompany?: boolean;
  /** Ordem escolhida arrastando (src/storage/order.ts); sem valor = nunca arrastado. */
  position?: number;
  clientName: string;
  phone: string;
  /** Uma das etapas do funil do ramo (SegmentProfile.crmStages). */
  stage: string;
  /** Último contato (ISO). */
  lastContactAt?: string;
  /** Texto livre de versões antigas ("Hoje, 14:32"). */
  lastContact?: string;
  notes?: string;
  createdAt?: string;
  /** Etiquetas livres para organizar os clientes ("Quente", "Indicação", "VIP"...). */
  tags?: string[];
}

/** Pasta da seção Arquivos. parentId null = pasta na raiz. */
/**
 * Quem vê a pasta pelo Locker: só o dono ou quem tem o link. "public" ficou de pastas
 * antigas e vale como "link" (a vitrine pública foi adiada: IMPLEMENTACOES-FUTURAS.md).
 */
export type FolderVisibility = 'private' | 'link' | 'public';

export interface FileFolder {
  id: string;
  name: string;
  parentId: string | null;
  createdAt: string;
  /** Sem valor = privada (padrão). */
  visibility?: FolderVisibility;
  /** Código do link público da pasta (locker.keyconapp.com/d/<código>); vem da nuvem. */
  shareToken?: string;
  /** Aparece no teclado (sem valor = sim). A pessoa escolhe no app ou no Locker web. */
  inKeyboard?: boolean;
  /** Ordem escolhida pela pessoa (no teclado e no Locker); sem valor = ordem padrão. */
  position?: number;
  /** Capa da página do link da pasta (formato das capas do Facebook); bucket "media". */
  coverUrl?: string;
  /** Caminho da capa no bucket (para apagar quando trocar). */
  coverPath?: string;
  /** "Com estrela" (como no Locker web). */
  starred?: boolean;
  /**
   * Conta empresa: o funcionário que pôs o item (o espaço dele dentro do Locker da
   * empresa: só ele e a empresa veem). Sem valor = da empresa.
   */
  memberId?: string;
  /**
   * Conta empresa: escondido dos funcionários (só o dono vê). Sem valor = todos os
   * funcionários veem (supabase/company-sync.sql). Numa pasta, vale para o que tem dentro.
   */
  teamHidden?: boolean;
}

/** Tipo de arquivo do Locker (o Locker web aceita também PDF, áudio e documentos). */
export type SavedFileType = 'image' | 'video' | 'audio' | 'pdf' | 'document' | 'other';

/** Arquivo guardado no Locker (fora do catálogo). */
export interface SavedFile {
  id: string;
  /** null = solto na raiz, fora de pasta. */
  folderId: string | null;
  type: SavedFileType;
  title: string;
  url: string;
  /**
   * Onde está o arquivo: "r2:<caminho>" no Cloudflare R2 (Locker), "<caminho>" no
   * bucket "media" do Supabase (versão antiga) ou vazio para link externo.
   */
  storagePath?: string;
  duration?: string;
  createdAt: string;
  /** Tipo do conteúdo (image/jpeg...) e tamanho em bytes: o Locker conta o espaço do plano. */
  mime?: string;
  size?: number;
  /** R2: o `url` é um link temporário; vale até aqui (ms) e o app renova antes de vencer. */
  urlExpiresAt?: number;
  /** Código do link público do arquivo (locker.keyconapp.com/f/<código>): abre sem login. Vem da nuvem. */
  shareToken?: string;
  /** Aparece no teclado (sem valor = sim). A pessoa escolhe no app ou no Locker web. */
  inKeyboard?: boolean;
  /** Ordem escolhida pela pessoa (no teclado e no Locker); sem valor = ordem padrão. */
  position?: number;
  /** "Com estrela" (como no Locker web). */
  starred?: boolean;
  /**
   * Conta empresa: o funcionário que pôs o item (o espaço dele dentro do Locker da
   * empresa: só ele e a empresa veem). Sem valor = da empresa.
   */
  memberId?: string;
  /**
   * Conta empresa: escondido dos funcionários (só o dono vê). Sem valor = todos os
   * funcionários veem (supabase/company-sync.sql). Numa pasta, vale para o que tem dentro.
   */
  teamHidden?: boolean;
}

/** Seção Arquivos: pastas, subpastas e os arquivos (mesmo dado no app e no teclado). */
export interface FilesData {
  folders: FileFolder[];
  files: SavedFile[];
}

/** Botões do menu do teclado (a ordem é escolhida pelo usuário). */
export type MenuTab = 'files' | 'products' | 'shortcuts' | 'agenda' | 'crm' | 'more';

/** Botões do menu + o teclado de letras (ícone fixo no topo). */
export type MainSystemTab = MenuTab | 'keyboard';

export type MoreSubMenu = 'settings' | null;

/** iPhone: um vídeo do Locker que o app já tentou preparar para o teclado (src/native/videoWarmup.ts). */
export interface TriedVideo {
  /** Quando foi a última vez (ms). */
  at: number;
  /** Quantas vezes parou no meio (a pessoa saiu do app). */
  stops: number;
  /** O iPhone não consegue preparar este. */
  failed?: boolean;
}

/** Medidas do teclado do iPhone, feitas por ele mesmo (em MB e em ms). */
export interface KeyboardPerf {
  at: number;
  /** Memória em uso agora, o pico desde que abriu e o máximo que o iPhone deixa. */
  usedMb: number;
  peakMb: number;
  limitMb: number;
  /** Do dedo soltar a tecla até a letra entrar no campo: o normal e os 10% piores. */
  keyMs?: number;
  keySlowMs?: number;
  /** Que teclado mediu a resposta: o clássico (React Native) ou o novo (teste, teclas em UIKit). */
  engine?: 'native' | 'classic';
}

export interface KeyboardData {
  seller: SellerProfile;
  folders: ProductFolder[];
  shortcuts: ShortcutsData;
  agenda: ScheduleItem[];
  crm: CRMLead[];
  files: FilesData;
  theme: ThemePreference;
}

/**
 * O que o teclado vai enviar (o iPhone copia para colar): o aviso muda com o tipo
 * (muitos apps não aceitam colar áudio, e o cartão já oferece o app KEYCON).
 */
export type MediaKind = 'audio' | 'video' | 'file';
