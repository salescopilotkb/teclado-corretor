/** Na web o arquivo já é um Blob (File.slice lê só o pedaço): não precisa do módulo nativo. */
export const FileChunk: {
  size(uri: string): Promise<number>;
  chunk(uri: string, offset: number, length: number): Promise<string>;
  remove(path: string): Promise<boolean>;
} | null = null;
