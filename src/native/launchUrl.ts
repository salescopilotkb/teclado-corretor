import { Linking, NativeModules } from 'react-native';

/**
 * O link que abriu o app (null = aberto pelo ícone).
 *
 * No Android vem da própria tela do app: com o teclado já ativo no mesmo processo,
 * Linking.getInitialURL() roda antes de existir uma tela e o React Native fecha o app.
 */
export function getLaunchUrl(): Promise<string | null> {
  const native = NativeModules.KeyboardBridge as { getLaunchUrl?: () => Promise<string | null> } | undefined;
  return native?.getLaunchUrl ? native.getLaunchUrl() : Linking.getInitialURL();
}
