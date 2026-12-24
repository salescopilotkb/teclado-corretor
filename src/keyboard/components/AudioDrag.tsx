/**
 * Segurar e arrastar o áudio para dentro da conversa que já está aberta, no teclado do iPhone
 * (ios/CorretorKeyboardExtension/AudioDrag.swift). Envolve o que a pessoa segura: o microfone do
 * cartão e o botão "Usar". O filho precisa ter um onLongPress (`keepHold`): é ele que fica com o
 * toque, para o cartão não levantar e o "Usar" não disparar ao soltar.
 *
 * No Android o áudio já vai direto pelo "Usar": lá só mostra o filho.
 */
import React from 'react';
import { Platform, UIManager, requireNativeComponent } from 'react-native';
import type { HostComponent, ViewProps } from 'react-native';

interface NativeProps extends ViewProps {
  url: string;
  name: string;
}

const NAME = 'KeyconAudioDrag';

let available: boolean | null = null;
/** Dá para arrastar o áudio aqui? (só na extensão de teclado do iPhone) */
export function canDragAudio(): boolean {
  if (available === null) {
    try {
      available = Platform.OS === 'ios' && !!UIManager.getViewManagerConfig?.(NAME);
    } catch {
      available = false;
    }
  }
  return available;
}

let Native: HostComponent<NativeProps> | null = null;
/** Área maior que o desenho, para o dedo acertar; não muda o tamanho do cartão. */
const TOUCH = { padding: 8, margin: -8 };

export const keepHold = () => {};

export function AudioDrag({ url, name, children }: { url: string; name: string; children: React.ReactElement }) {
  if (!canDragAudio()) return children;
  if (!Native) Native = requireNativeComponent<NativeProps>(NAME);
  return (
    <Native url={url} name={name} style={TOUCH}>
      {children}
    </Native>
  );
}
