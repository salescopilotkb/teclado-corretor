/**
 * Enviar arquivos pelo app (iPhone): se o "Colar" não aparecer na conversa, a pessoa pede
 * ao teclado para enviar pelo app (keycon://share), que abre o compartilhamento do iPhone
 * com o WhatsApp à mão. Nativo: ios/CorretorKeyboard/KeyconShare.m.
 */
import { NativeModules, Share } from 'react-native';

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
  if (Native) {
    const paths = await Native.fetch(urls, original);
    onReady?.();
    return Native.share(paths, caption);
  }
  // Sem o módulo (Android, web): compartilha o texto e os links
  const message = [caption, ...urls].filter(Boolean).join('\n');
  const result = await Share.share({ message });
  return result.action === Share.sharedAction ? 'shared' : 'cancelled';
}
