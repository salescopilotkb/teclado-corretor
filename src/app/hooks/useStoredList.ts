import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { onCompanySharedChange } from '../../storage/storage';

/**
 * Lista lida do armazenamento compartilhado com o teclado. Relê ao voltar
 * para o app: o que foi cadastrado pelo teclado (na conversa) aparece aqui.
 */
export function useStoredList<T>(read: () => T[]): [T[], () => void] {
  const [list, setList] = useState<T[]>(read);
  const reload = useCallback(() => setList(read()), [read]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => s === 'active' && reload());
    // Funcionário: a conta principal mudou o que a equipe vê (sem fechar um cadastro aberto)
    const off = onCompanySharedChange(reload);
    return () => {
      sub.remove();
      off();
    };
  }, [reload]);
  return [list, reload];
}
