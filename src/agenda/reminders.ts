/**
 * Avisos da agenda (app e teclado). Cada compromisso guarda quando avisar
 * (ScheduleItem.reminder) e daqui sai a lista de notificações, que vai inteira
 * para o nativo (src/native/Reminders.ts): ele marca as que faltam e desmarca as
 * de compromissos apagados, concluídos ou que já passaram.
 *
 * A lista é refeita sempre que a agenda muda neste aparelho, quando o app abre e
 * quando volta para a frente (compromissos vindos da nuvem ou do teclado).
 */
import { AppState } from 'react-native';
import { t } from '../i18n';
import { formatClock } from '../i18n/clock';
import {
  canScheduleExactReminders,
  openExactAlarmSettings,
  requestReminderPermission,
  syncReminderList,
} from '../native/Reminders';
import type { NativeReminder } from '../native/Reminders';
import { Repo, storage } from '../storage/storage';
import type { ReminderOption, ScheduleItem } from '../types';
import { addDays, formatDayMedium, kindLabel } from './agenda';

/** Aviso de um compromisso novo: 30 min antes (dá tempo de se preparar ou se deslocar). */
export const DEFAULT_REMINDER: ReminderOption = '30m';

/** Compromisso do dia todo: o aviso conta a partir das 9h. */
const ALL_DAY_TIME = '09:00';

/** O iPhone guarda no máximo 64 avisos marcados por app: vão os mais próximos. */
const MAX_REMINDERS = 60;

const OFFSET_MIN: Record<Exclude<ReminderOption, 'none' | 'custom'>, number> = {
  at: 0,
  '15m': 15,
  '30m': 30,
  '1h': 60,
  '1d': 24 * 60,
};

/** As opções do campo "Avisar", na ordem da tela. */
export function reminderOptions(): Array<{ value: ReminderOption; label: string }> {
  return [
    { value: 'none', label: t('Sem aviso') },
    { value: 'at', label: t('Na hora') },
    { value: '15m', label: t('15 min antes') },
    { value: '30m', label: t('30 min antes') },
    { value: '1h', label: t('1 h antes') },
    { value: '1d', label: t('1 dia antes') },
    { value: 'custom', label: t('Personalizado') },
  ];
}

/** "AAAA-MM-DD" + "HH:MM" → Date no fuso do aparelho (null se inválido). */
function localDate(date: string, time: string): Date | null {
  const d = date.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const h = time.match(/^(\d{1,2}):(\d{2})$/);
  if (!d || !h) return null;
  return new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(h[1]), Number(h[2]));
}

/** "AAAA-MM-DD HH:MM" do aviso personalizado → [dia, hora]. */
export function splitReminderAt(at: string | undefined): [string, string] | null {
  const m = at?.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}:\d{2})/);
  return m ? [m[1], m[2]] : null;
}

/** Aviso personalizado inicial: 9h do dia do compromisso (como "no dia, às 9h"). */
export function defaultCustomReminder(date: string): string {
  return `${date} ${ALL_DAY_TIME}`;
}

/** Quando avisar (ms), ou null (sem aviso, concluído ou data inválida). */
export function reminderTime(item: ScheduleItem): number | null {
  const option = item.reminder;
  if (!option || option === 'none' || item.done) return null;
  if (option === 'custom') {
    const parts = splitReminderAt(item.reminderAt);
    return parts ? localDate(parts[0], parts[1])?.getTime() ?? null : null;
  }
  const minutes = OFFSET_MIN[option];
  if (minutes === undefined) return null;
  // "1 dia antes": mesmo horário do dia anterior (certo também na troca de horário de verão)
  if (option === '1d') return localDate(addDays(item.date, -1), item.time || ALL_DAY_TIME)?.getTime() ?? null;
  const start = localDate(item.date, item.time || ALL_DAY_TIME);
  return start ? start.getTime() - minutes * 60 * 1000 : null;
}

/** Texto do aviso: "Reunião · quinta, 24/10 às 14:00 · Ana Souza". */
function reminderBody(item: ScheduleItem): string {
  const day = formatDayMedium(item.date);
  const when = item.time ? t('{day} às {time}', { day, time: formatClock(item.time) }) : t('{day}, dia todo', { day });
  return [kindLabel(item), when, item.clientName].filter(Boolean).join(' · ');
}

/** Avisos que ainda vão tocar, do mais próximo ao mais distante. */
export function pendingReminders(items: ScheduleItem[], now = Date.now()): NativeReminder[] {
  const out: NativeReminder[] = [];
  for (const item of items) {
    const at = reminderTime(item);
    if (at === null || at <= now) continue;
    out.push({ id: item.id, at, title: item.title, body: reminderBody(item) });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, MAX_REMINDERS);
}

let timer: ReturnType<typeof setTimeout> | null = null;

/** Refaz os avisos a partir da agenda gravada (junta várias mudanças seguidas numa só). */
export function syncReminders(delayMs = 300): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    syncReminderList(pendingReminders(Repo.getAgenda())).catch(() => {});
  }, delayMs);
}

const ASKED_KEY = 'reminders.permissionAsked';
const EXACT_ASKED_KEY = 'reminders.exactAsked';

/**
 * Só no app: pede a permissão de notificação quando há aviso marcado. `always` =
 * a pessoa acabou de salvar um compromisso com aviso; senão, pergunta uma vez só.
 * No Android 12+, sem "Alarmes e lembretes", oferece (uma vez) ligar para o aviso
 * tocar na hora certa.
 */
export async function ensureReminderPermission(always: boolean, ask: (onAllow: () => void) => void): Promise<void> {
  if (!always && storage.getBoolean(ASKED_KEY)) return;
  if (!pendingReminders(Repo.getAgenda()).length) return;
  storage.set(ASKED_KEY, true);
  const granted = await requestReminderPermission();
  if (!granted || storage.getBoolean(EXACT_ASKED_KEY)) return;
  if (await canScheduleExactReminders()) return;
  storage.set(EXACT_ASKED_KEY, true);
  ask(() => {
    openExactAlarmSettings().catch(() => {});
  });
}

/**
 * Só no app: refaz os avisos ao abrir, a cada volta para a frente e sempre que a
 * agenda gravada muda (inclusive pela nuvem e ao sair da conta, que apaga tudo).
 */
export function startReminderSync(): () => void {
  syncReminders(0);
  const changes = storage.addOnValueChangedListener(key => {
    // 'user.agenda' = a chave da agenda em storage.ts (KEYS.agenda)
    if (key === 'user.agenda') syncReminders();
  });
  const appState = AppState.addEventListener('change', state => {
    if (state === 'active') syncReminders(0);
  });
  return () => {
    changes.remove();
    appState.remove();
  };
}
