/**
 * Cursor para cima e para baixo pelas linhas do texto (espaço arrastado na vertical),
 * mantendo a coluna, como as setas ↑ ↓ de um computador.
 *
 * `starts` são os começos das linhas como aparecem no campo (inclusive as quebradas
 * pela largura — FieldText informa); sem eles, valem as quebras de linha do texto.
 * Na primeira linha (subindo) ou na última (descendo) o cursor FICA onde está: o
 * dedo que escorrega um pouco na vertical não joga o cursor para o começo ou o fim.
 *
 * `text` é o texto inteiro, `caret` a posição do cursor; devolve a nova posição.
 */
export function caretAfterLines(text: string, caret: number, lines: number, starts?: number[]): number {
  const pos = Math.max(0, Math.min(caret, text.length));
  if (!lines) return pos;
  const ls = validStarts(text, starts) ?? textLineStarts(text);
  const lineOf = (p: number) => {
    let i = 0;
    while (i + 1 < ls.length && ls[i + 1] <= p) i++;
    return i;
  };
  const current = lineOf(pos);
  const target = Math.max(0, Math.min(ls.length - 1, current + lines));
  if (target === current) return pos;
  // Fim da linha de destino: antes da quebra (ou do espaço onde a linha quebrou)
  const end = target + 1 < ls.length ? ls[target + 1] - 1 : text.length;
  let next = Math.min(ls[target] + (pos - ls[current]), Math.max(ls[target], end));
  // Não para no meio de um emoji
  if (next > 0 && next < text.length && /[\uDC00-\uDFFF]/.test(text[next])) next--;
  return next;
}

/** Começos das linhas pelas quebras de linha do texto. */
export function textLineStarts(text: string): number[] {
  const out = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') out.push(i + 1);
  return out;
}

/** Os começos informados pelo campo, se ainda batem com o texto atual. */
function validStarts(text: string, starts?: number[]): number[] | null {
  if (!starts || !starts.length || starts[0] !== 0) return null;
  for (let i = 1; i < starts.length; i++) if (starts[i] <= starts[i - 1] || starts[i] > text.length) return null;
  return starts;
}
