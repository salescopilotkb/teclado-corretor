/**
 * Digitar vem primeiro. O teclado roda no mesmo processo JS que a cópia na nuvem,
 * o Locker e o plano (no Android, o mesmo do app): uma sincronização no meio da
 * digitação segura as teclas (o "teclado travando", pior em celular fraco).
 *
 *  - noteTyping(): cada toque numa tecla avisa aqui;
 *  - runWhenIdle(fn): roda `fn` só depois de um tempo sem toques. Se a pessoa
 *    voltar a digitar antes, espera de novo. Pedidos com a mesma `id` se juntam
 *    (só a última roda).
 *
 * Modo leve (celular fraco ou em economia de bateria): esperas maiores, sem os
 * enfeites (aurora no fundo, cursor piscando) e menos sincronização.
 */
import { KeyboardBridge } from '../../native/KeyboardBridge';

let lastTyping = 0;

/** Um toque numa tecla (ou no campo de um formulário do teclado). */
export function noteTyping() {
  lastTyping = Date.now();
}

/** A pessoa digitou nos últimos `ms`? */
export const typedWithin = (ms: number) => Date.now() - lastTyping < ms;

const pending = new Map<string, ReturnType<typeof setTimeout>>();

/** Quanto tempo sem toques conta como "parou de digitar". */
const quietMs = () => (lite ? 3500 : 2000);

/**
 * Roda `fn` quando a pessoa parar de digitar (e nunca antes de `delayMs`).
 * Mesma `id` = substitui o pedido anterior.
 */
export function runWhenIdle(id: string, fn: () => void, delayMs = 0) {
  const old = pending.get(id);
  if (old) clearTimeout(old);
  const due = Date.now() + delayMs;
  const tick = () => {
    const wait = Math.max(due - Date.now(), lastTyping + quietMs() - Date.now());
    if (wait > 0) {
      pending.set(id, setTimeout(tick, wait));
      return;
    }
    pending.delete(id);
    try {
      fn();
    } catch {
      // trabalho de fundo nunca derruba o teclado
    }
  };
  pending.set(id, setTimeout(tick, Math.max(delayMs, 0)));
}

/** Cancela um pedido que ainda não rodou. */
export function cancelIdle(id: string) {
  const old = pending.get(id);
  if (old) clearTimeout(old);
  pending.delete(id);
}

// ── Modo leve ────────────────────────────────────────────────────────────

let lite = false;
const liteListeners = new Set<(on: boolean) => void>();

/** Celular fraco ou em economia de bateria: o teclado corta os enfeites. */
export const isLiteMode = () => lite;

export function onLiteModeChange(cb: (on: boolean) => void): () => void {
  liteListeners.add(cb);
  return () => {
    liteListeners.delete(cb);
  };
}

/** Pergunta ao celular (economia de bateria e memória). Chamado a cada vez que o teclado abre. */
export function refreshLiteMode(): Promise<boolean> {
  return KeyboardBridge.getDeviceHints()
    .then(h => {
      const next = !!h && (h.powerSave || h.lowEnd);
      if (next !== lite) {
        lite = next;
        liteListeners.forEach(cb => cb(next));
      }
      return lite;
    })
    .catch(() => lite);
}
