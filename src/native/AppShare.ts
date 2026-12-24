/**
 * Enviar arquivos pelo app (iPhone): se o "Colar" não aparecer na conversa, a pessoa pede
 * ao teclado para enviar pelo app (keycon://share), que abre o compartilhamento do iPhone
 * com o WhatsApp à mão. Nativo: ios/CorretorKeyboard/KeyconShare.m.
 */
import { NativeModules } from 'react-native';

interface KeyconShareNative {
  /** Deixa os arquivos no iPhone e devolve o caminho de cada um. */
  fetch(urls: string[], original: boolean): Promise<string[]>;
  share(paths: string[], caption: string): Promise<'shared' | 'cancelled'>;
}

const Native: KeyconShareNative | undefined = NativeModules.KeyconShare;

interface ShareOptions {
  /** Os bytes como estão no Locker, não a versão do vídeo feita para a conversa. */
  original?: boolean;
  /** Os arquivos já estão no iPhone: o compartilhamento vai abrir. */
  onReady?: () => void;
}

/** Baixa os arquivos e abre o compartilhamento com o texto junto (legenda). */
export async function shareFiles(urls: string[], caption: string, { original = false, onReady }: ShareOptions = {}): Promise<'shared' | 'cancelled'> {
  // Só o iPhone tem este caminho. Sem o módulo, dá erro: um link nunca vai no lugar do arquivo
  if (!Native) throw new Error('Não foi possível enviar.');
  const paths = await Native.fetch(urls, original);
  onReady?.();
  return Native.share(paths, caption);
}
