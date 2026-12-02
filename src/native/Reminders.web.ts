/**
 * Avisos da agenda — versão WEB (site de testes): não há notificação. Mesma API
 * do Reminders.ts, sem fazer nada.
 */
export interface NativeReminder {
  id: string;
  at: number;
  title: string;
  body: string;
}

export const canRemind = false;

export async function requestReminderPermission(): Promise<boolean> {
  return false;
}
export async function scheduleReminder(_id: string, _at: number, _title: string, _body: string): Promise<void> {}
export async function cancelReminder(_id: string): Promise<void> {}
export async function cancelAllReminders(): Promise<void> {}
export async function syncReminderList(_list: NativeReminder[]): Promise<void> {}
export async function canScheduleExactReminders(): Promise<boolean> {
  return true;
}
export async function openExactAlarmSettings(): Promise<void> {}
export function onReminderTap(_fn: () => void): () => void {
  return () => {};
}
