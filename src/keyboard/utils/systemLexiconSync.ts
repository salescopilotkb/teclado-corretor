/**
 * iPhone: busca no sistema os nomes da agenda e as substituições de texto (UILexicon)
 * e entrega ao corretor (typing/systemLexicon). Uma vez ao abrir o teclado e de novo a
 * cada 5 minutos, sempre quando a pessoa para de digitar (nunca no meio das teclas).
 */
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { setSystemLexicon } from '../typing/systemLexicon';
import { runWhenIdle } from './idle';

const REFRESH_MS = 5 * 60_000;
let fetchedAt = 0;

export function refreshSystemLexicon() {
  if (!KeyboardBridge.isIosKeyboard || Date.now() - fetchedAt < REFRESH_MS) return;
  fetchedAt = Date.now();
  runWhenIdle(
    'systemLexicon',
    () => {
      KeyboardBridge.getSystemLexicon()
        .then(setSystemLexicon)
        .catch(() => {
          // Tenta de novo na próxima vez que o teclado abrir
          fetchedAt = 0;
        });
    },
    600,
  );
}
