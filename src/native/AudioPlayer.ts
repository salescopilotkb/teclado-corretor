/**
 * Tocador dos áudios dos atalhos (ouvir antes e depois de salvar), no app e no
 * teclado: módulo nativo KeyconAudioPlayer (Android: AudioPlayerModule.kt;
 * iPhone: ios/Shared/KeyconAudioPlayer.m). Um áudio por vez: tocar outro para o
 * anterior. Aceita o arquivo recém-gravado e o link do áudio salvo na nuvem.
 */
import { NativeModules } from 'react-native';

interface PlayerNative {
  /** true = tocou até o fim; false = foi parado ou trocado por outro. */
  play(uri: string): Promise<boolean>;
  stop(): Promise<boolean>;
}

const Native: PlayerNative | undefined = NativeModules.KeyconAudioPlayer;

export const canPlay = !!Native;

/** Toca o áudio; termina quando ele acaba ou é parado. */
export async function playAudio(uri: string): Promise<boolean> {
  if (!Native) return false;
  return Native.play(uri);
}

export async function stopAudio(): Promise<void> {
  await Native?.stop().catch(() => {});
}
