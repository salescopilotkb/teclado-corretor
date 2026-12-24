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
  pause?(): Promise<boolean>;
  resume?(): Promise<boolean>;
  /** Termina quando chegou ao ponto (ms). Antes de o áudio abrir, vale assim que ele abrir. */
  seek?(ms: number): Promise<boolean>;
  /** Em ms; null = nada aberto. duration 0 = ainda não sabe. */
  status?(): Promise<{ position: number; duration: number } | null>;
}

const Native: PlayerNative | undefined = NativeModules.KeyconAudioPlayer;

export const canPlay = !!Native;
/** Pausar e andar pelo áudio (barra de tempo). */
export const canSeek = !!Native?.seek && !!Native.pause && !!Native.resume && !!Native.status;

/** Toca o áudio; termina quando ele acaba ou é parado. */
export async function playAudio(uri: string): Promise<boolean> {
  if (!Native) return false;
  return Native.play(uri);
}

export async function stopAudio(): Promise<void> {
  await Native?.stop().catch(() => {});
}

export async function pauseAudio(): Promise<void> {
  await Native?.pause?.().catch(() => {});
}

export async function resumeAudio(): Promise<void> {
  await Native?.resume?.().catch(() => {});
}

export async function seekAudio(ms: number): Promise<void> {
  await Native?.seek?.(Math.round(ms)).catch(() => {});
}

export async function audioStatus(): Promise<{ position: number; duration: number } | null> {
  return (await Native?.status?.().catch(() => null)) ?? null;
}
