/**
 * Soltar um arquivo numa tela do app: ele entra pelo mesmo caminho do botão "Escolher do
 * computador" daquela tela (foto do perfil, áudio dos Atalhos...). O botão é acionado e o
 * seletor (painel/MediaPicker.ts) entrega o arquivo solto, sem abrir a janela.
 */
let dropped: File[] = [];

export function takeDropped(): File[] {
  const files = dropped;
  dropped = [];
  return files;
}

/** Os botões de escolher arquivo que aceitam este tipo, do mais específico ao mais geral. */
const buttonsFor = (file: File): string[] =>
  file.type.startsWith('audio/') ? ['audio-file', 'files'] : ['avatar-files', 'files', 'gallery'];

/** true = a tela aberta recebeu. */
export function dropInto(area: HTMLElement, files: File[]): boolean {
  const file = files[0];
  if (!file) return false;
  const button = buttonsFor(file)
    .map(key => area.querySelector<HTMLElement>(`[data-testid="source-${key}"]`))
    .find(b => b && b.getAttribute('aria-disabled') !== 'true');
  if (!button) return false;
  dropped = files;
  button.click();
  // A tela pode não ter pedido (ex.: já há um envio): não sobra para o próximo
  setTimeout(() => (dropped = []), 1000);
  return true;
}

/** Veio só um endereço (ex.: arrastado da página do Google Drive), sem o arquivo dentro. */
export const isOnlyLink = (dt: DataTransfer | null): boolean => !!dt && !dt.types.includes('Files') && dt.types.includes('text/uri-list');
