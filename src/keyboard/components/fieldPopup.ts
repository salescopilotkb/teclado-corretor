/**
 * O popup "Colar / Selecionar tudo" dos campos do teclado: só um aberto por vez, e
 * ele some quando a pessoa toca em qualquer outro lugar (outra caixa, uma tecla —
 * começou a digitar —, um botão), como o popup do celular.
 *
 * Quem abre o popup registra como fechá-lo (claimFieldPopup). A raiz do teclado
 * chama closeFieldPopup no começo de todo toque; o próprio campo, se foi ele o
 * tocado, abre de novo logo depois. Os botões do popup agem no começo do toque
 * (onPressIn), antes de o popup sumir.
 */
let closer: (() => void) | null = null;

/** Este campo abriu o popup: o que estava aberto em outro campo fecha. */
export function claimFieldPopup(close: () => void) {
  if (closer && closer !== close) closer();
  closer = close;
}

/** O popup deste campo já fechou sozinho (não precisa mais ser avisado). */
export function releaseFieldPopup(close: () => void) {
  if (closer === close) closer = null;
}

/** Fecha o popup aberto (toque em qualquer lugar do teclado, digitação). */
export function closeFieldPopup() {
  const c = closer;
  closer = null;
  c?.();
}
