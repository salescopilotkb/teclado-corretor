/**
 * Avisos (notificações) da agenda, no app e no teclado: módulo nativo
 * KeyconReminders (Android: reminders/RemindersModule.kt, com AlarmManager;
 * iPhone: ios/Shared/KeyconReminders.m, com UNUserNotificationCenter).
 *
 * Quem decide o que avisar é o JS (src/agenda/reminders.ts): ele manda a lista
 * inteira em sync() e o nativo marca o que falta e desmarca o que sobrou.
 */
import { AppState, NativeModules, PermissionsAndroid, Platform } from 'react-native';

export interface NativeReminder {
  id: string;
  /** Quando avisar (ms desde 1970). */
  at: number;
  title: string;
  body: string;
}

interface RemindersNative {
  schedule(id: string, at: number, title: string, body: string): Promise<boolean>;
  cancel(id: string): Promise<boolean>;
  cancelAll(): Promise<boolean>;
  sync(list: NativeReminder[]): Promise<boolean>;
  /** iPhone: pede a permissão (só no app). Android: só diz se as notificações estão ligadas. */
  requestPermission(): Promise<boolean>;
  /** Android 12+: pode marcar o aviso na hora exata ("Alarmes e lembretes")? */
  canScheduleExact(): Promise<boolean>;
  openExactAlarmSettings(): Promise<boolean>;
  /** iPhone: a pessoa tocou num aviso (com o app fechado)? Lê e apaga. */
  consumeTap(): Promise<boolean>;
}

const Native: RemindersNative | undefined = NativeModules.KeyconReminders;

export const canRemind = !!Native;

/** Pede para mostrar notificações (Android 13+ e iPhone). true = pode avisar. */
export async function requestReminderPermission(): Promise<boolean> {
  if (!Native) return false;
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
      if (granted !== PermissionsAndroid.RESULTS.GRANTED) return false;
    }
    return await Native.requestPermission();
  } catch {
    // No teclado do Android não há tela para pedir: segue sem
    return false;
  }
}

export async function scheduleReminder(id: string, at: number, title: string, body: string): Promise<void> {
  await Native?.schedule(id, at, title, body).catch(() => {});
}

export async function cancelReminder(id: string): Promise<void> {
  await Native?.cancel(id).catch(() => {});
}

export async function cancelAllReminders(): Promise<void> {
  await Native?.cancelAll().catch(() => {});
}

export async function syncReminderList(list: NativeReminder[]): Promise<void> {
  await Native?.sync(list).catch(() => {});
}

export async function canScheduleExactReminders(): Promise<boolean> {
  if (!Native || Platform.OS !== 'android') return true;
  return Native.canScheduleExact().catch(() => true);
}

export async function openExactAlarmSettings(): Promise<void> {
  await Native?.openExactAlarmSettings().catch(() => {});
}

/**
 * iPhone: avisa quando a pessoa tocou num aviso. O AppDelegate guarda o toque (e
 * também manda o link keycon://agenda); aqui ele é lido ao abrir e a cada volta
 * para o app, o que cobre o app que estava fechado. Android: o toque já abre o
 * app pelo link keycon://agenda.
 */
export function onReminderTap(fn: () => void): () => void {
  const native = Native;
  if (!native || Platform.OS !== 'ios') return () => {};
  const check = () =>
    native
      .consumeTap()
      .then(tapped => tapped && fn())
      .catch(() => {});
  check();
  const sub = AppState.addEventListener('change', state => state === 'active' && check());
  return () => sub.remove();
}
