/**
 * A conta nas telas do app dentro do painel: dados deste navegador, cópia na nuvem
 * (produtos, atalhos, agenda e clientes), equipe e plano. É o mesmo caminho do celular:
 * o que muda aqui chega ao teclado, e o que muda no celular chega aqui.
 */
import type { Session } from '@supabase/supabase-js';
import { startCompanySync } from '../../../src/company/companySync';
import { getLanguage, isLang } from '../../../src/i18n';
import { applyProfileLanguages } from '../../../src/i18n/profile';
import { refreshPlan, watchPlan } from '../../../src/plans/plan';
import { pullProfile, restoreSession } from '../../../src/services/auth';
import { Repo } from '../../../src/storage/storage';
import { pullCloudBackup, saveToCloudNow, startCloudBackup } from '../../../src/sync/cloudBackup';
import type { SellerProfile } from '../../../src/types';
import { PREVIEW } from '../demo';
import { applyLanguage, chosenLanguage, chooseLanguage } from '../lang';
import { themePreference } from '../theme';
import { seedDemo } from './demoContent';

/** Com o painel aberto e à vista, confere de tempos em tempos se o celular mudou algo. */
const CHECK_EVERY_MS = 60_000;
/** Primeira visita: espera a nuvem no máximo isto antes de mostrar as telas. */
const FIRST_LOAD_MS = 9000;

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Moeda e formato do perfil; o idioma da tela é o escolhido nesta página, se houver. */
export function showProfile(profile: SellerProfile) {
  applyProfileLanguages({ ...profile, language: chosenLanguage() ?? profile.language });
  applyLanguage(getLanguage());
}

/** Ajustes › Idioma: muda a conta e também esta página. */
export function profileChanged(profile: SellerProfile) {
  if (isLang(profile.language)) {
    if (chosenLanguage()) chooseLanguage(profile.language);
    else applyLanguage(profile.language);
  }
  applyProfileLanguages(profile);
}

let current: { userId: string; ready: Promise<void> } | null = null;

/** Prepara os dados da conta neste navegador (uma vez por conta aberta). */
export function openAccount(session: Session): Promise<void> {
  const userId = session.user.id;
  if (current?.userId === userId) return current.ready;
  const ready = (async () => {
    if (PREVIEW) {
      seedDemo(userId);
      showProfile(Repo.getSeller());
      return;
    }
    // Outra conta usou este navegador: os dados dela saem antes de qualquer tela
    await restoreSession();
    Repo.setTheme(themePreference());
    const first = !Repo.getFolders().length && !Repo.getAllAgenda().length;
    const profile = pullProfile()
      .then(p => showProfile(p ?? Repo.getSeller()))
      .catch(() => showProfile(Repo.getSeller()));
    const load = Promise.all([profile, refreshPlan().catch(() => null), pullCloudBackup(true)]);
    // Já havia dados aqui: as telas abrem na hora e se atualizam quando a nuvem responder
    if (first) await Promise.race([load, wait(FIRST_LOAD_MS)]);
    else await Promise.race([profile, wait(1500)]);
  })();
  current = { userId, ready };
  return ready;
}

/** Enquanto o painel está aberto: nuvem, equipe e plano em dia. */
export function keepInSync(userId: string): () => void {
  if (PREVIEW) return () => {};
  const stops = [startCloudBackup(), startCompanySync(), watchPlan(userId)];
  const timer = setInterval(() => document.visibilityState === 'visible' && pullCloudBackup().catch(() => {}), CHECK_EVERY_MS);
  const onShow = () => document.visibilityState === 'visible' && refreshPlan().catch(() => {});
  document.addEventListener('visibilitychange', onShow);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onShow);
    stops.forEach(stop => stop());
  };
}

/**
 * Antes de sair: sobe o que faltava e tira deste computador os dados dos clientes.
 * false = não deu para subir tudo (sem internet): nada foi apagado.
 */
export async function closeAccount(force = false): Promise<boolean> {
  if (PREVIEW) return true;
  const saved = await Promise.race([saveToCloudNow().catch(() => false), wait(10_000).then(() => false)]);
  if (!saved && !force) return false;
  current = null;
  Repo.clearUserData();
  Repo.clearAuth();
  return true;
}
