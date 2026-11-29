/**
 * Cursor para cima e para baixo pelas linhas do texto (espaço arrastado na vertical),
 * mantendo a coluna, como as setas ↑ ↓ de um computador. Usa as quebras de linha do
 * texto; quem desenha o campo (Android) faz melhor com as setas do próprio sistema.
 *
 * `text` é o texto inteiro, `caret` a posição do cursor; devolve a nova posição.
 */
export function caretAfterLines(text: string, caret: number, lines: number): number {
  let pos = Math.max(0, Math.min(caret, text.length));
  if (!lines) return pos;
  const lineStart = (p: number) => text.lastIndexOf('\n', p - 1) + 1;
  const lineEnd = (p: number) => {
    const n = text.indexOf('\n', p);
    return n < 0 ? text.length : n;
  };
  const column = pos - lineStart(pos);
  for (let i = 0; i < Math.abs(lines); i++) {
    const start = lineStart(pos);
    if (lines < 0) {
      // Primeira linha: vai para o começo do texto
      if (start === 0) return 0;
      const prevStart = lineStart(start - 1);
      pos = Math.min(prevStart + column, start - 1);
    } else {
      const end = lineEnd(pos);
      // Última linha: vai para o fim do texto
      if (end >= text.length) return text.length;
      const nextStart = end + 1;
      pos = Math.min(nextStart + column, lineEnd(nextStart));
    }
  }
  return pos;
}
