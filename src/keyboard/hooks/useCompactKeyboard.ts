/**
 * Teclado "baixo e largo" (celular deitado): o menu vira uma linha só, a barra de
 * sugestões e o espaço entre as fileiras ficam menores, e as teclas ficam com a
 * altura que sobra.
 *
 * Decidido pelo tamanho do próprio teclado (CorretorKeyboard mede ao aparecer e ao
 * girar), e não pela tela: dentro do teclado do Android e da extensão do iPhone a
 * medida da tela nem sempre acompanha o giro. Tablet deitado continua no layout
 * normal (sobra altura).
 */
import { createContext, useContext } from 'react';

/** Mais largo que 1,6× a altura e mais baixo que 360 pontos. */
export const isCompactSize = (width: number, height: number) => height > 0 && height < 360 && width >= height * 1.6;

export const CompactKeyboardContext = createContext(false);

/** true = layout compacto (celular deitado). */
export const useCompactKeyboard = () => useContext(CompactKeyboardContext);
