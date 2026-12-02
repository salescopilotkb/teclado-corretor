/**
 * Enviar arquivos pelo app (iPhone): o teclado não pode colocar áudio nem foto na
 * conversa, então pede ao app (keycon://share) e o app abre o compartilhamento do
 * iPhone com o WhatsApp à mão. Nativo: ios/CorretorKeyboard/KeyconShare.m.
 */
import { NativeModules, Share } from 'react-native';

interface KeyconShareNative {
  share(urls: string[], caption: string): Promise<'shared' | 'cancelled'>;
}

const Native: KeyconShareNative | undefined = NativeModules.KeyconShare;

/** Baixa os arquivos e abre o compartilhamento com o texto junto (legenda). */
export async function shareFiles(urls: string[], caption: string): Promise<'shared' | 'cancelled'> {
  if (Native) return Native.share(urls, caption);
  // Sem o módulo (Android, web): compartilha o texto e os links
  const message = [caption, ...urls].filter(Boolean).join('\n');
  const result = await Share.share({ message });
  return result.action === Share.sharedAction ? 'shared' : 'cancelled';
}
