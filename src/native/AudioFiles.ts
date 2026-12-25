/**
 * iPhone: uma cópia de cada áudio dos Atalhos no app Arquivos (No Meu iPhone › KEYCON), com o nome
 * do atalho. De lá a pessoa manda por qualquer conversa (WhatsApp: + › Documento).
 * Módulo: ios/CorretorKeyboard/KeyconAudioFiles.m. No Android não existe: nada acontece.
 */
import { AppState, NativeModules } from 'react-native';
import { onShortcutsChange, Repo } from '../storage/storage';

interface AudioFilesNative {
  sync(items: { id: string; url: string; name: string }[]): void;
}

const Native: AudioFilesNative | null = NativeModules.KeyconAudioFiles ?? null;
/** Várias mudanças seguidas (a cópia da nuvem chegando) viram uma. */
const DELAY_MS = 1500;

/** Mantém a pasta igual aos Atalhos enquanto a conta está aberta; ao sair dela, os áudios saem também. */
export function startAudioFiles(): () => void {
  if (!Native) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  const later = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      Native.sync(Repo.getAllShortcuts().audios.filter(a => a.audioUrl).map(a => ({ id: a.id, url: a.audioUrl, name: a.title })));
    }, DELAY_MS);
  };
  const stopWatching = onShortcutsChange(later);
  // O teclado também cria, renomeia e apaga atalhos
  const sub = AppState.addEventListener('change', state => state === 'active' && later());
  later();
  return () => {
    if (timer) clearTimeout(timer);
    stopWatching();
    sub.remove();
    Native.sync([]);
  };
}
