/**
 * Limites do Locker: espaço de cada plano (sem limite de tamanho por arquivo, só o
 * teto técnico de 5 GB do armazenamento).
 */
import { t } from '../i18n';

const MB = 1024 * 1024;
const GB = 1024 * MB;

/** Imagem, vídeo ou qualquer outro arquivo (PDF, documento, áudio...). */
export type LockerKind = 'image' | 'video' | 'other';

/**
 * Sem limite de tamanho por arquivo no Locker (decisão de 2026-12-13): conta só o espaço
 * do plano. Fica o teto técnico do armazenamento (Cloudflare R2 aceita até 5 GB num
 * envio só), o mesmo do servidor (supabase/functions/locker) e do teclado do Android
 * (MediaFiles.kt e MediaPickActivity.kt).
 */
export const MAX_FILE_BYTES = 5 * GB;

/** Teto para escolher um arquivo no aparelho. */
export const MAX_PICK_BYTES = MAX_FILE_BYTES;

export const lockerKindOf = (mime: string | undefined): LockerKind =>
  mime?.startsWith('image/') ? 'image' : mime?.startsWith('video/') ? 'video' : 'other';

/** Limite de cada tipo no plano (supabase/plans.sql); null = sem limite (só o teto técnico). */
export type LockerSizeLimits = Partial<Record<'maxImageBytes' | 'maxVideoBytes' | 'maxOtherBytes', number | null>>;

/** Mensagem pronta quando o arquivo passa do limite (null = cabe). */
export function lockerSizeError(mime: string | undefined, size: number | undefined, plan?: LockerSizeLimits): string | null {
  const kind = lockerKindOf(mime);
  const fromPlan = kind === 'image' ? plan?.maxImageBytes : kind === 'video' ? plan?.maxVideoBytes : plan?.maxOtherBytes;
  const limit = Math.min(fromPlan ?? MAX_FILE_BYTES, MAX_FILE_BYTES);
  if (!size || size <= limit) return null;
  const mb = Math.round(limit / MB);
  if (mb >= 1024) {
    const gb = Math.round(mb / 1024);
    if (kind === 'video') return t('O vídeo passa de {gb} GB. Grave um mais curto ou mande o link.', { gb });
    return t('O arquivo passa de {gb} GB. Escolha um menor.', { gb });
  }
  if (kind === 'image') return t('A foto passa de {mb} MB. Escolha uma menor.', { mb });
  if (kind === 'video') return t('O vídeo passa de {mb} MB. Grave um mais curto ou mande o link.', { mb });
  return t('O arquivo passa de {mb} MB. Escolha um menor.', { mb });
}

export type LockerPlanId = 'free' | 'basic' | 'plus' | 'pro' | 'enterprise';

/**
 * Planos de assinatura. Free = sem assinatura (1 pasta com 3 arquivos). Enterprise:
 * espaço combinado com o suporte. Os limites completos de cada plano ficam no
 * servidor (supabase/plans.sql, tabela plan_limits).
 */
export const LOCKER_PLANS: Record<LockerPlanId, { name: string; bytes: number | null }> = {
  free: { name: 'Free', bytes: 5 * GB },
  basic: { name: 'Basic', bytes: 100 * GB },
  plus: { name: 'Plus', bytes: 500 * GB },
  pro: { name: 'Pro', bytes: 1024 * GB },
  enterprise: { name: 'Enterprise', bytes: null },
};

export const isLockerPlan = (v: unknown): v is LockerPlanId => typeof v === 'string' && v in LOCKER_PLANS;

/** Nome do plano na tela ("Grátis" traduzido; os pagos têm o mesmo nome em todo idioma). */
export const lockerPlanName = (plan: LockerPlanId): string => (plan === 'free' ? t('Grátis') : LOCKER_PLANS[plan].name);

/** "1,2 GB", "340 MB", "12 KB" (vírgula ou ponto conforme o idioma). */
export function formatBytes(bytes: number, lang: 'pt' | 'en' | 'es' = 'pt'): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = Math.max(0, bytes);
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  // Uma casa só em GB e TB abaixo de 10, e só se não for redondo ("1,2 GB", "5 GB")
  const oneDecimal = value.toFixed(1);
  const digits = unit >= 3 && value < 10 && !oneDecimal.endsWith('.0') ? 1 : 0;
  const text = value.toFixed(digits);
  return `${lang === 'en' ? text : text.replace('.', ',')} ${units[unit]}`;
}
