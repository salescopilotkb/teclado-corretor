/** Web: arrastar o áudio para a conversa só existe no teclado do iPhone. */
import type React from 'react';

export const canDragAudio = () => false;
export const keepHold = () => {};

export function AudioDrag({ children }: { url: string; name: string; children: React.ReactElement }) {
  return children;
}
