/**
 * Produtos, Atalhos, Agenda, CRM e Ajustes no computador: as telas do próprio app
 * (react-native-web), com os mesmos dados, limites e regras do celular.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AgendaScreen } from '../../../src/app/screens/AgendaScreen';
import { ClientsScreen } from '../../../src/app/screens/ClientsScreen';
import { CompanyScreen } from '../../../src/app/screens/CompanyScreen';
import { PlansScreen } from '../../../src/app/screens/PlansScreen';
import { ProfileSettingsScreen } from '../../../src/app/screens/ProfileSettingsScreen';
import { ShortcutsManagerScreen } from '../../../src/app/screens/ShortcutsManagerScreen';
import type { ShortcutTab } from '../../../src/app/screens/ShortcutsManagerScreen';
import { PlanLocked } from '../../../src/app/components/PlanLocked';
import { onCompanyProductsChange } from '../../../src/company/companySync';
import { t } from '../../../src/i18n';
import { useLanguage } from '../../../src/i18n/useLanguage';
import { ThemeProvider } from '../../../src/keyboard/theme';
import { appBack } from '../../../src/navigation/back';
import { dependentNotice, getPlan, onOpenPlans } from '../../../src/plans/plan';
import { usePlan } from '../../../src/plans/usePlan';
import { Repo } from '../../../src/storage/storage';
import { getCloudState, onCloudBackupChange, onCloudState } from '../../../src/sync/cloudBackup';
import type { CloudState } from '../../../src/sync/cloudBackup';
import { applyTheme } from '../theme';
import { closeAccount, keepInSync, openAccount, profileChanged } from './account';
import { ask, Dialogs, isAsking } from './Dialogs';
import { dropInto } from './drop';
import { Home } from './Home';
import { Products } from './Products';
import type { PanelSection } from './sections';
import type { Session } from '@supabase/supabase-js';

export { closeAccount, ask };

/** Com o que uma parte abre (botões do Início). */
export interface OpenWith {
  newProduct?: boolean;
  shortcuts?: ShortcutTab;
  clientId?: string;
}

function useScheme(): 'dark' | 'light' {
  const read = () => (document.documentElement.dataset.theme === 'light' ? 'light' : 'dark');
  const [scheme, setScheme] = useState<'dark' | 'light'>(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setScheme(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  return scheme;
}

export default function Screens({
  session,
  section,
  visit,
  openWith,
  onOpen,
  onSignOut,
  onCloud,
}: {
  session: Session;
  section: PanelSection;
  /** Muda a cada clique no menu: a parte volta para a tela principal dela. */
  visit: number;
  openWith: OpenWith;
  onOpen: (section: PanelSection, openWith?: OpenWith) => void;
  onSignOut: () => void;
  onCloud: (state: CloudState) => void;
}) {
  const userId = session.user.id;
  const [ready, setReady] = useState(false);
  const [seller, setSeller] = useState(() => Repo.getSeller());
  /** O que veio de outro aparelho: a tela se refaz, menos com um cadastro aberto. */
  const [fresh, setFresh] = useState(0);
  const [news, setNews] = useState(false);
  const [sub, setSub] = useState<'plans' | 'company' | null>(null);
  /** Segurando um arquivo por cima da tela. Produtos cuida do próprio arrastar. */
  const [over, setOver] = useState(false);
  const own = section === 'products' && !sub;
  const area = useRef<HTMLDivElement>(null);
  const typed = useRef(false);
  const plan = usePlan();
  const scheme = useScheme();
  const language = useLanguage();

  useEffect(() => {
    let on = true;
    setReady(false);
    openAccount(session).then(() => {
      if (!on) return;
      setSeller(Repo.getSeller());
      setReady(true);
    });
    return () => {
      on = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  useEffect(() => {
    if (!ready) return;
    onCloud(getCloudState());
    const offs = [onCloudState(onCloud), keepInSync(userId)];
    return () => offs.forEach(off => off());
  }, [ready, userId, onCloud]);

  const refresh = () => {
    typed.current = false;
    setNews(false);
    setSeller(Repo.getSeller());
    setFresh(v => v + 1);
  };
  useEffect(() => {
    const arrived = () => {
      // Um campo já preenchido ou um cadastro aberto: avisa, em vez de apagar o que a pessoa escreveu
      const open = (area.current?.querySelectorAll('input, textarea, select').length ?? 0) > 1;
      if (typed.current || open) setNews(true);
      else refresh();
    };
    const offs = [onCloudBackupChange(arrived), onCompanyProductsChange(arrived)];
    return () => offs.forEach(off => off());
  }, []);

  useEffect(() => {
    typed.current = false;
    setNews(false);
    setSub(null);
    area.current?.scrollTo?.(0, 0);
  }, [section, visit]);

  useEffect(
    () =>
      onOpenPlans(screen => {
        if (screen === 'keep') return onOpen('locker');
        if (getPlan().role === 'dependent') return ask(t('Conta da empresa'), dependentNotice());
        setSub(screen);
      }),
    [onOpen],
  );

  // Esc: volta uma tela, como o "voltar" do celular
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || section === 'locker' || isAsking()) return;
      if (typed.current && (e.target as HTMLElement).closest?.('input, textarea')) return (e.target as HTMLElement).blur();
      appBack.handle();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [section]);

  const key = `${language}-${seller.segment}-${visit}-${fresh}`;
  const screen = () => {
    if (sub === 'plans') return <PlansScreen onBack={() => setSub(null)} />;
    if (sub === 'company') return <CompanyScreen onBack={() => setSub(null)} />;
    if (section === 'home') return <Home key={key} onOpen={onOpen} seller={seller} plan={plan} />;
    if (section === 'products') return <Products key={key} startNew={openWith.newProduct} />;
    if (section === 'shortcuts') return <ShortcutsManagerScreen key={key} initialTab={openWith.shortcuts} />;
    if (section === 'agenda') return plan.limits.agenda ? <AgendaScreen key={key} presetClientId={openWith.clientId} /> : <PlanLocked feature="agenda" />;
    if (section === 'clients')
      return plan.limits.crm ? <ClientsScreen key={key} onSchedule={lead => onOpen('agenda', { clientId: lead.id })} /> : <PlanLocked feature="crm" />;
    if (section === 'settings')
      return (
        <ProfileSettingsScreen
          key={`${visit}-${fresh}`}
          onProfileChange={p => {
            setSeller(p);
            profileChanged(p);
          }}
          onThemeChange={applyTheme}
          onLogout={onSignOut}
        />
      );
    return null;
  };

  return (
    <>
      {section === 'locker' ? null : (
        <div
          className={`painel-area is-${sub ?? section} ${over ? 'dropping' : ''}`}
          ref={area}
          onInput={() => (typed.current = true)}
          onDragOver={e => {
            if (own || !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={e => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
          onDrop={e => {
            if (own || !e.dataTransfer.types.includes('Files')) return;
            e.preventDefault();
            setOver(false);
            if (!dropInto(e.currentTarget, Array.from(e.dataTransfer.files))) {
              ask(t('Onde este arquivo entra?'), t('Para guardar, solte no Locker. Para usar numa foto ou num áudio, abra primeiro o cadastro e solte lá.'), [
                { text: t('Fechar'), style: 'cancel' },
                { text: t('Abrir o Locker'), onPress: () => onOpen('locker') },
              ]);
            }
          }}>
          {news ? (
            <button className="painel-news" onClick={refresh}>
              {t('Chegaram novidades do celular.')} <b>{t('Atualizar')}</b>
            </button>
          ) : null}
          {ready ? (
            <ThemeProvider preference={scheme} glass>
              {!sub && (section === 'home' || section === 'products') ? (
                screen()
              ) : (
                <div className="painel-tela">
                  <View style={{ flex: 1, minHeight: 0 }}>{screen()}</View>
                </div>
              )}
            </ThemeProvider>
          ) : (
            <div className="splash" aria-busy="true">
              <span className="spinner" />
              <span className="sr-only">{t('Carregando…')}</span>
            </div>
          )}
        </div>
      )}
      <Dialogs />
    </>
  );
}
