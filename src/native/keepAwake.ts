/**
 * iPhone: a tela não apaga enquanto o app envia um arquivo ou prepara um vídeo. Com ela
 * apagada, o iPhone para o app no meio (ios/CorretorKeyboard/KeyconScreen.m).
 * Android e web: sem o módulo, nada acontece.
 */
import { NativeModules } from 'react-native';

const Native: { keepAwake(on: boolean): void } | undefined = NativeModules.KeyconScreen;
let holds = 0;

/** Segura a tela ligada até chamar a função devolvida. */
export function keepAwake(): () => void {
  if (!Native) return () => {};
  if (++holds === 1) Native.keepAwake(true);
  let held = true;
  return () => {
    if (!held) return;
    held = false;
    if (--holds === 0) Native.keepAwake(false);
  };
}
