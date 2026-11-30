/**
 * Onde o dedo tocou num campo do teclado (FieldText): a posição no texto, entre as
 * duas letras mais próximas, a partir das linhas do campo e da largura das letras.
 */
export interface Line {
  /** Índice no texto onde a linha começa. */
  start: number;
  text: string;
  x: number;
  y: number;
  height: number;
}

/**
 * A posição no texto (entre duas letras) mais perto do ponto (x, y) tocado, dadas as
 * linhas do campo e a largura de cada letra.
 */
export function indexAtPoint(lines: Line[], x: number, y: number, widthOf: (c: string) => number, textLength: number): number {
  if (!lines.length) return textLength;
  let li = lines.findIndex(l => y < l.y + l.height);
  if (li < 0) li = lines.length - 1;
  const line = lines[li];
  let left = line.x;
  let at = line.start;
  const chars = Array.from(line.text);
  for (const c of chars) {
    if (c === '\n') return at;
    const w = widthOf(c);
    if (x < left + w / 2) return at;
    left += w;
    at += c.length;
  }
  // Depois da última letra de uma linha quebrada pela largura: antes do espaço onde
  // ela quebrou (senão o cursor apareceria no começo da linha de baixo)
  if (li < lines.length - 1 && /\s$/.test(line.text)) return Math.max(line.start, at - 1);
  return Math.min(at, textLength);
}
