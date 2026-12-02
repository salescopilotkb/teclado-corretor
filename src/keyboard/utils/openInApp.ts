/**
 * O teclado abre o app KEYCON numa tela (e com uma ação): o pedido fica guardado no
 * armazenamento dividido e o link keycon://... traz o app para a frente.
 * Usado no iPhone, onde o teclado não pode usar galeria, câmera nem microfone.
 */
import { Platform } from 'react-native';
import { appLinkUrl, requestApp } from '../../navigation/appLink';
import type { AppLinkRequest } from '../../navigation/appLink';
import { KeyboardBridge } from '../../native/KeyboardBridge';

/** O teclado consegue abrir o app? (sem isso, só o aviso para fazer pelo app) */
export const canOpenInApp = KeyboardBridge.canOpenApp;

export async function openInApp(request: AppLinkRequest): Promise<boolean> {
  requestApp(request);
  if (Platform.OS === 'web') return KeyboardBridge.openApp();
  try {
    return await KeyboardBridge.openUrl(appLinkUrl(request));
  } catch {
    return KeyboardBridge.openApp();
  }
}
