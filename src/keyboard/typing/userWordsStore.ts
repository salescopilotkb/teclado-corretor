/**
 * Liga o que o teclado aprende (userWords) ao armazenamento que o app e o teclado
 * dividem. Importado pelo teclado e pela tela "Configurações do teclado" do app.
 *
 * O dicionário é de cada CONTA, não do aparelho: fica em
 * typing.userWords.<id da conta>.<idioma> e vai junto na cópia na nuvem da conta
 * (src/sync/cloudBackup.ts). Outra pessoa entrando no mesmo celular não vê as
 * palavras da anterior; a mesma pessoa em outro celular recebe as dela.
 */
import { Repo, storage } from '../../storage/storage';
import type { Lang } from '../../i18n';
import { resetUserWords, setUserWordsStore } from './userWords';
import { runWhenIdle } from '../utils/idle';

/** Prefixo das chaves do dicionário (a cópia na nuvem e a troca de conta usam). */
export const USER_WORDS_PREFIX = 'typing.userWords.';

const owner = () => Repo.getUserId() || 'anon';
const keyFor = (lang: Lang) => `${USER_WORDS_PREFIX}${owner()}.${lang}`;

setUserWordsStore({
  load: lang => {
    const mine = storage.getString(keyFor(lang));
    if (mine !== undefined) return mine;
    // Antes o dicionário era do aparelho: passa a ser da conta que está usando
    const legacy = storage.getString(`${USER_WORDS_PREFIX}${lang}`);
    if (legacy !== undefined && Repo.getUserId()) {
      storage.set(keyFor(lang), legacy);
      storage.delete(`${USER_WORDS_PREFIX}${lang}`);
    }
    return legacy;
  },
  save: (lang, json) => storage.set(keyFor(lang), json),
  schedule: (fn, delayMs) => runWhenIdle('userWords', fn, delayMs),
});

/** Trocou de conta (ou de dono do aparelho): o teclado relê o dicionário da conta nova. */
let lastOwner = owner();
export function syncUserWordsOwner() {
  const now = owner();
  if (now !== lastOwner) {
    lastOwner = now;
    resetUserWords();
  }
}

// Correção automática e sugestões: junto com as outras Configurações do teclado
export { AUTOCORRECT_KEY, autocorrectOn, setAutocorrect, SUGGESTIONS_KEY, suggestionsOn, setSuggestions } from '../keyboardSettings';
