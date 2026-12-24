/**
 * Leitura em pedaços dos arquivos do aparelho (Android: FileChunkModule.kt; iPhone:
 * ios/Shared/KeyconFileChunk.m), para o Locker mandar vídeos enormes em partes sem
 * carregar o arquivo inteiro na memória. Sem o módulo: null (envio do jeito antigo).
 */
import { NativeModules } from 'react-native';

interface FileChunkNative {
  size(uri: string): Promise<number>;
  chunk(uri: string, offset: number, length: number): Promise<string>;
  remove(path: string): Promise<boolean>;
  /** iPhone: a foto (HEIC, WebP...) em JPEG, no máximo 2048 px. */
  toJpeg?(uri: string): Promise<string>;
  /** iPhone: apaga as cópias antigas que o app deixou (menos as de `keep`). Devolve os bytes. */
  sweep?(keep: string[]): Promise<number>;
}

export const FileChunk: FileChunkNative | null = NativeModules.KeyconFileChunk ?? null;
