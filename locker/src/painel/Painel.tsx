/**
 * Painel do KEYCON no computador: o menu e as partes. O Locker é o Drive de sempre; as
 * outras partes (telas do app) só são baixadas depois do login.
 */
import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { t } from '../../../src/i18n';
import type { PlanInfo } from '../../../src/plans/planInfo';
import { supabase } from '../data';
import { DEMO, leaveDemo } from '../demo';
import { Drive } from '../Drive';
import { Icon } from '../icons';
import { LanguagePicker } from '../LanguagePicker';
import { clearOffline, useOnline } from '../offline';
import { FreeLocker } from '../PlanGate';
import { isOnlyLink } from './drop';
import type { OpenWith } from './Screens';
import { readSection, SECTIONS, sectionUrl } from './sections';
import type { PanelSection } from './sections';
import './painel.css';

(globalThis as { __KEYCON_PANEL__?: boolean }).__KEYCON_PANEL__ = true;
const loadScreens = () => import('./Screens');
const Screens = lazy(loadScreens);

type Cloud = 'saved' | 'saving' | 'waiting';

export function Painel({ session, plan }: { session: Session; plan: PlanInfo }) {
  const userId = session.user.id;
  const email = session.user.email ?? '';
  const [section, setSection] = useState<PanelSection>(readSection);
  const [visit, setVisit] = useState(0);
  const [openWith, setOpenWith] = useState<OpenWith>({});
  /** O Locker abre na primeira visita e fica montado: um envio não para ao trocar de parte. */
  const [lockerOpened, setLockerOpened] = useState(section === 'locker');
  const lockerUrl = useRef(section === 'locker' ? location.href : '/?app=locker');
  const [account, setAccount] = useState(false);
  const [cloud, setCloud] = useState<Cloud>('saved');
  const [leaving, setLeaving] = useState(false);
  const online = useOnline();
  // Plano grátis: o Locker continua só no celular
  const lockerAllowed = plan.role === 'dependent' || plan.status === 'open' || plan.limits.locker;

  const open = useCallback((next: PanelSection, using: OpenWith = {}) => {
    if (readSection() === 'locker') lockerUrl.current = location.href;
    history.pushState(null, '', next === 'locker' ? lockerUrl.current : sectionUrl(next));
    if (next === 'locker') setLockerOpened(true);
    setOpenWith(using);
    setSection(next);
    setVisit(v => v + 1);
    setAccount(false);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const next = readSection();
      if (next === 'locker') setLockerOpened(true);
      setSection(next);
    };
    addEventListener('popstate', onPop);
    return () => removeEventListener('popstate', onPop);
  }, []);

  // Soltar um arquivo fora de um lugar de receber não troca a página pelo arquivo
  useEffect(() => {
    // Um endereço dentro de um campo de texto: o navegador escreve nele, como sempre
    const inField = (e: DragEvent) => e.target instanceof Element && !!e.target.closest('input, textarea');
    const onOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files') || (isOnlyLink(e.dataTransfer) && !inField(e))) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) return e.preventDefault();
      if (!isOnlyLink(e.dataTransfer) || inField(e)) return;
      e.preventDefault();
      loadScreens().then(({ ask }) =>
        ask(
          t('Veio só o link, não o arquivo'),
          t('A página do Google Drive não entrega o arquivo ao arrastar. Baixe o arquivo, ou use o Google Drive para computador: a pasta dele aparece no seu computador e dali você arrasta para cá.'),
        ),
      );
    };
    addEventListener('dragover', onOver);
    addEventListener('drop', onDrop);
    return () => {
      removeEventListener('dragover', onOver);
      removeEventListener('drop', onDrop);
    };
  }, []);

  // Fechar a aba com algo ainda subindo: o navegador pergunta antes
  useEffect(() => {
    if (cloud === 'saved') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [cloud]);

  useEffect(() => {
    const name = SECTIONS.find(s => s.id === section)!.label;
    document.title = `${t(name)} · KEYCON`;
  });

  const signOut = useCallback(async () => {
    if (DEMO) return leaveDemo();
    setAccount(false);
    setLeaving(true);
    const { closeAccount, ask } = await loadScreens();
    const finish = async (force: boolean) => {
      if (!(await closeAccount(force))) {
        setLeaving(false);
        ask(t('Ainda há mudanças para salvar'), t('Não deu para enviar tudo para a nuvem. Se você sair agora, o que mudou por último se perde.'), [
          { text: t('Ficar'), style: 'cancel' },
          { text: t('Sair mesmo assim'), style: 'destructive', onPress: () => finish(true) },
        ]);
        return;
      }
      await clearOffline(userId).catch(() => {});
      // Só este navegador: o celular continua conectado
      await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
      history.replaceState(null, '', '/');
      setLeaving(false);
    };
    await finish(false);
  }, [userId]);

  const state: { icon: 'check' | 'cloudOff' | 'arrowUp'; short: string; long: string } = !online
    ? { icon: 'cloudOff', short: t('Sem internet'), long: t('Sem internet: o que você mudar sobe quando ela voltar.') }
    : cloud === 'saved'
      ? { icon: 'check', short: t('Salvo'), long: t('Tudo salvo na nuvem. O teclado busca sozinho.') }
      : { icon: 'arrowUp', short: t('Salvando…'), long: t('Enviando as mudanças para a nuvem.') };

  return (
    <div className={`painel in-${section}`}>
      <nav className="trilho" aria-label={t('Menu')}>
        <a
          className="trilho-logo"
          href="/"
          aria-label="KEYCON"
          onClick={e => {
            e.preventDefault();
            open('home');
          }}>
          <img src="/k-mark.png" alt="" width={36} height={36} />
        </a>
        <ul>
          {SECTIONS.map(s => (
            <li key={s.id}>
              <button className={`trilho-item ${section === s.id ? 'on' : ''}`} aria-current={section === s.id ? 'page' : undefined} onClick={() => open(s.id)}>
                <span className="trilho-icon">
                  <Icon name={s.icon} size={22} />
                </span>
                {t(s.label)}
              </button>
            </li>
          ))}
        </ul>
        <div className="trilho-end">
          <span className={`trilho-cloud ${online ? cloud : 'off'}`} title={state.long} role="status">
            <Icon name={state.icon} size={16} />
            {state.short}
          </span>
          <button className="avatar" aria-label={t('Conta: {email}', { email })} aria-expanded={account} onClick={() => setAccount(v => !v)}>
            {(email[0] || '?').toUpperCase()}
          </button>
          {account ? (
            <>
              <div className="backdrop" onClick={() => setAccount(false)} />
              <div className="popover trilho-pop" role="menu">
                <div className="account-email">{email}</div>
                <div className="account-lang">
                  <LanguagePicker compact />
                </div>
                <button role="menuitem" className="menu-item" onClick={() => open('settings')}>
                  <Icon name="gear" size={18} />
                  {t('Ajustes')}
                </button>
                <button role="menuitem" className="menu-item" onClick={signOut}>
                  <Icon name="logout" size={18} />
                  {t('Sair')}
                </button>
              </div>
            </>
          ) : null}
        </div>
      </nav>

      <div className="painel-main">
        {lockerOpened ? (
          <div className="painel-locker" hidden={section !== 'locker'}>
            {lockerAllowed ? <Drive session={session} plan={plan} active={section === 'locker'} onSignOut={signOut} /> : <FreeLocker />}
          </div>
        ) : null}
        <ScreensGuard>
          <Suspense
            fallback={
              section === 'locker' ? null : (
                <div className="splash" aria-busy="true">
                  <span className="spinner" />
                </div>
              )
            }>
            <Screens session={session} section={section} visit={visit} openWith={openWith} onOpen={open} onSignOut={signOut} onCloud={setCloud} />
          </Suspense>
        </ScreensGuard>
      </div>
      {leaving ? (
        <div className="dialog-layer over" aria-busy="true">
          <div className="dialog painel-leaving">
            <span className="spinner" />
            <p>{t('Salvando tudo antes de sair…')}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Sem internet na primeira visita (ou versão nova publicada): o Locker continua, e aqui dá para tentar de novo. */
class ScreensGuard extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="splash painel-failed" role="alert">
        <div>
          <p>{t('Não foi possível abrir esta parte. Verifique a internet e tente de novo.')}</p>
          <button className="btn primary" onClick={() => location.reload()}>
            {t('Tentar de novo')}
          </button>
        </div>
      </div>
    );
  }
}
