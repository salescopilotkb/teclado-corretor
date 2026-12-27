/**
 * App.tsx — App KEYCON (container do teclado)
 * -------------------------------------------------------------
 * Conta do usuário, Início (teclado, primeiros passos, tutorial),
 * catálogo, atalhos e Conta. Cada aba abre na sua tela principal;
 * os detalhes ficam em submenus dentro dela.
 */
import React, { useEffect, useState } from 'react';
import { getLaunchUrl } from '../native/launchUrl';
import { appBack, useAppBack } from '../navigation/back';
import {
  Alert,
  AppState,
  BackHandler,
  Keyboard,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  Text,
  View,
  Linking,
} from 'react-native';
import { checkSession, pullProfile, pullTheme, pushTheme, restoreSession, signOut, startAuthSync } from '../services/auth';
import { startLockerSync } from '../files/locker';
import { onCompanyProductsChange, startCompanySync } from '../company/companySync';
import { startAudioFiles } from '../native/AudioFiles';
import { startVideoWarmup } from '../native/videoWarmup';
import { onCloudBackupChange, startCloudBackup } from '../sync/cloudBackup';
import { supabase } from '../services/supabase';
import { onSessionLost } from '../services/session';
import { getSegment } from '../segments/segments';
import { Repo } from '../storage/storage';
import type { SellerProfile, ThemePreference } from '../types';
import { KeyconLogo } from '../keyboard/components/KeyconLogo';
import { Icon } from '../keyboard/components/Icon';
import { makeStyles, onCoralText, radius, spacing, ThemeProvider, useColors } from '../keyboard/theme';
import { AppBackdrop, FlatScene } from './components/AppBackdrop';
import { GlassTestScreen } from './screens/GlassTestScreen';
import { LiquidTabBar } from './components/LiquidTabBar';
import { ProfilePhoto } from './components/ProfilePhoto';
import { StatusBanner } from './components/StatusBanner';
import { flushPendingAvatar, pendingAvatarUri } from '../profile/avatar';
import { FileChunk } from '../native/FileChunk';
import { t } from '../i18n';
import { applyProfileLanguages } from '../i18n/profile';
import { useLanguage } from '../i18n/useLanguage';
import { AuthScreen } from './screens/AuthScreen';
import { HomeScreen } from './screens/HomeScreen';
import type { AppTarget, HomeSection } from './screens/HomeScreen';
import { usePendingSteps } from './screens/HomeScreen';
import { homeApp } from './homeApps';
import type { HomeAppId } from './homeApps';
import { ProductsManagerScreen } from './screens/ProductsManagerScreen';
import { ProfileSettingsScreen } from './screens/ProfileSettingsScreen';
import type { AccountSection } from './screens/ProfileSettingsScreen';
import { AgendaScreen } from './screens/AgendaScreen';
import { ClientsScreen } from './screens/ClientsScreen';
import { ScreenFade } from './components/ScreenFade';
import { FilesManagerScreen } from './screens/FilesManagerScreen';
import { TutorialScreen } from './screens/TutorialScreen';
import { KeyboardActivationScreen } from './screens/KeyboardActivationScreen';
import { isKeyboardReadyNow } from './screens/KeyboardSetupScreen';
import { DEMO_MODE } from '../config/demo';
import { PlanLocked } from './components/PlanLocked';
import { onOpenPlans, openPlans, refreshPlan } from '../plans/plan';
import type { PlanScreen } from '../plans/plan';
import { PlansScreen } from './screens/PlansScreen';
import { KeepFilesScreen } from './screens/KeepFilesScreen';
import { CompanyScreen } from './screens/CompanyScreen';
import { KeyboardBridge } from '../native/KeyboardBridge';
import { CompanyBlocked } from './components/PlanLocked';
import { dependentNotice, getPlan, watchPlan } from '../plans/plan';
import { startBilling, stopBilling } from '../plans/billing';
import { usePlan } from '../plans/usePlan';
import { TrialOffer } from './components/TrialOffer';
import { NewPasswordScreen } from './screens/NewPasswordScreen';
import { MuseAllowScreen } from './screens/MuseAllowScreen';
import type { MuseRequest } from '../muse/muse';
import { onAppLink, requestAppTab, startAppLinks } from '../navigation/appLink';
import { startReminderSync } from '../agenda/reminders';
import { onReminderTap } from '../native/Reminders';
import { shareFiles } from '../native/AppShare';
import { keepAwake } from '../native/keepAwake';

type AppTab = 'home' | 'products' | 'clients' | 'agenda' | 'files' | 'profile';

/** Apps do Início que são abas do app (os outros abrem dentro do Início ou por cima). */
const APP_TABS: Partial<Record<HomeAppId, AppTab>> = {
  products: 'products',
  clients: 'clients',
  agenda: 'agenda',
  files: 'files',
  profile: 'profile',
};
/** Barra de baixo (fixa): depois do Início, nesta ordem. */
const TAB_BAR_APPS: HomeAppId[] = ['files', 'products', 'shortcuts', 'agenda', 'clients', 'profile'];
/** Apps que abrem num submenu do Início. */
const HOME_SECTIONS: Partial<Record<HomeAppId, HomeSection>> = {
  shortcuts: 'shortcuts',
  keyboard: 'keyboard',
  steps: 'steps',
};

// Idioma e moeda do perfil salvo, antes da primeira tela
applyProfileLanguages(Repo.getSeller());

export default function App() {
  const [theme, setTheme] = useState<ThemePreference>(() => Repo.getTheme());
  // keycon://glass-test: tela de teste do vidro (teste automático no emulador, sem login)
  const [glassTest, setGlassTest] = useState(false);
  useEffect(() => {
    getLaunchUrl()
      .then(url => setGlassTest(!!url && url.startsWith('keycon://glass-test')))
      .catch(() => {});
  }, []);
  // O Locker web segue o tema do app: o tema deste aparelho vai para a conta
  useEffect(() => {
    pushTheme(theme).catch(() => {});
  }, [theme]);
  return (
    // Liquid Glass: o app usa a paleta de vidro sobre a aurora
    <ThemeProvider preference={theme} glass>
      {glassTest ? <GlassTestScreen /> : <AppShell onThemeChange={setTheme} />}
    </ThemeProvider>
  );
}

function AppShell({ onThemeChange }: { onThemeChange: (theme: ThemePreference) => void }) {
  const colors = useColors();
  const styles = useStyles();
  const barStyle = colors.scheme === 'dark' ? 'light-content' : 'dark-content';
  // Android 15+: o app fica entre as barras do sistema; a cor atrás delas segue o tema
  useEffect(() => {
    KeyboardBridge.setAppBackground(colors.canvas);
  }, [colors.canvas]);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => Repo.isLoggedIn());
  // Idioma: a área logada é recriada no idioma novo; o login/cadastro só redesenha
  // (para não perder o que já foi digitado)
  const language = useLanguage();
  const [currentTab, setCurrentTab] = useState<AppTab>('home');
  // Teclado do celular aberto: a barra de baixo some (senão sobe junto e cobre o formulário)
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  /** Muda a cada toque no menu: a aba volta para a tela principal dela. */
  const [tabVisit, setTabVisit] = useState(0);
  const [accountSection, setAccountSection] = useState<AccountSection>('root');
  /** Submenu do Início aberto pela barra (ex.: Atalhos). */
  const [homeSection, setHomeSection] = useState<HomeSection>('root');
  /** Ficha do cliente → "Agendar": a Agenda abre o cadastro com ele. */
  const [scheduleClientId, setScheduleClientId] = useState<string | null>(null);
  /** Teclado do iPhone → "+ Novo produto": o Catálogo abre já no cadastro. */
  const [productStart, setProductStart] = useState<{ folderId?: string } | null>(null);
  // Tutorial abre sozinho no primeiro acesso da conta
  const [showTutorial, setShowTutorial] = useState(() => Repo.isLoggedIn() && !Repo.isTutorialSeen());
  // Depois do tutorial, antes de entrar no app: ativar o teclado (se ainda não estiver ativo)
  const [showActivation, setShowActivation] = useState(false);
  // Perfil (nome no avatar, ramo nos menus); as telas releem o ramo ao abrir
  const [seller, setSeller] = useState<SellerProfile>(() => Repo.getSeller());
  const segment = getSegment(seller.segment);

  // "Voltar" do celular (botão ou gesto): volta uma tela no app; numa aba do
  // menu, volta para o Início; no Início, o Android fecha o app como sempre
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => appBack.handle());
    return () => sub.remove();
  }, []);
  useAppBack(
    () => {
      setAccountSection('root');
      setScheduleClientId(null);
      setCurrentTab('home');
      setTabVisit(v => v + 1);
    },
    isAuthenticated && !showTutorial && currentTab !== 'home',
  );

  // Acesso criado pela empresa com uma senha inicial: no primeiro login, a pessoa cria a própria
  const [mustChangePassword, setMustChangePassword] = useState(false);
  useEffect(() => {
    if (!isAuthenticated) return;
    supabase.auth
      .getSession()
      .then(({ data }) => setMustChangePassword(!!data.session?.user.user_metadata?.must_change_password))
      .catch(() => {});
  }, [isAuthenticated]);

  // O servidor não aceita mais o login: avisa e oferece entrar de novo. Quem está no meio de
  // um cadastro pode escolher "Agora não" e terminar; o que já foi salvo fica no aparelho
  useEffect(() => {
    if (!isAuthenticated) return;
    let open = false;
    return onSessionLost(() => {
      if (open) return;
      open = true;
      Alert.alert(t('Entre na conta de novo'), t('Seu login neste celular venceu. O que você já salvou continua aqui e volta a sincronizar assim que você entrar.'), [
        { text: t('Agora não'), style: 'cancel', onPress: () => (open = false) },
        { text: t('Entrar'), onPress: () => setIsAuthenticated(false) },
      ], { onDismiss: () => (open = false) });
    });
  }, [isAuthenticated]);

  // Links keycon://locker (o botão da nuvem no teclado): o app abre direto na aba Locker
  useEffect(() => startAppLinks(), []);
  // Avisos da agenda: refeitos ao abrir, ao voltar para o app e quando a agenda muda
  // (nuvem, teclado, sair da conta). Tocar num aviso abre a Agenda
  useEffect(() => startReminderSync(), []);
  useEffect(() => onReminderTap(() => requestAppTab('agenda')), []);
  /** O Muse pediu para se conectar a esta conta (keycon://muse): a tela Permitir abre por cima. */
  const [museRequest, setMuseRequest] = useState<MuseRequest | null>(null);
  /** O teclado pediu para enviar um arquivo: baixando, antes de o compartilhamento abrir. */
  const [fetchingShare, setFetchingShare] = useState(false);
  useEffect(() => {
    if (!isAuthenticated || showTutorial) return;
    return onAppLink(({ tab, action }) => {
      if (action?.type === 'muse') return setMuseRequest(action.request);
      // iPhone: o áudio que não colou na conversa (foto e vídeo saem sempre pelo teclado): o
      // compartilhamento abre por cima do app, com o WhatsApp à mão
      if (action?.type === 'share') {
        // O que já está no iPhone abre na hora: o aviso só aparece se demorar
        const slow = setTimeout(() => setFetchingShare(true), 400);
        const release = keepAwake();
        const onReady = () => {
          release();
          clearTimeout(slow);
          setFetchingShare(false);
        };
        shareFiles(action.urls, action.caption ?? '', { original: action.original, onReady }).catch(e => {
          onReady();
          Alert.alert(t('Atenção'), e instanceof Error ? t(e.message) : t('Não foi possível enviar.'));
        });
        if (!tab) return;
      }
      if (!tab) return;
      setPlanScreen(null);
      setAccountSection('root');
      setScheduleClientId(null);
      setProductStart(action?.type === 'new-product' ? { folderId: action.folderId } : null);
      if (tab === 'shortcuts') {
        // Teclado do iPhone → "Gravar áudio": os Áudios abrem prontos para gravar
        setHomeSection(action?.type === 'audio-shortcut' ? 'record' : 'shortcuts');
        setCurrentTab('home');
      } else setCurrentTab(tab);
      setTabVisit(v => v + 1);
    });
  }, [isAuthenticated, showTutorial]);

  // Locker: com login, os Arquivos sincronizam com a nuvem (Cloudflare R2 + tempo real)
  useEffect(() => {
    if (!isAuthenticated) return;
    const stopLocker = startLockerSync();
    // Funcionário: os produtos e o Locker da empresa chegam sozinhos (src/company/companySync.ts)
    const stopCompany = startCompanySync();
    const offCompany = onCompanyProductsChange(() => setTabVisit(v => v + 1));
    // iPhone: prepara aos poucos os vídeos do Locker para o teclado colar (src/native/videoWarmup.ts)
    const stopWarmup = startVideoWarmup();
    return () => {
      stopWarmup();
      offCompany();
      stopCompany();
      stopLocker();
    };
  }, [isAuthenticated]);

  // Produtos, atalhos, agenda e clientes: cópia na nuvem (Cloudflare R2). Se o que veio
  // de lá mudou os dados (app reinstalado, outro aparelho), a tela aberta recarrega
  useEffect(() => {
    if (!isAuthenticated) return;
    const stop = startCloudBackup();
    const off = onCloudBackupChange(() => {
      setTabVisit(v => v + 1);
    });
    return () => {
      off();
      stop();
    };
  }, [isAuthenticated]);

  // iPhone: os áudios dos Atalhos também ficam no app Arquivos (src/native/AudioFiles.ts)
  useEffect(() => (isAuthenticated ? startAudioFiles() : undefined), [isAuthenticated]);

  // Plano da conta (o que pode usar): ao entrar e a cada volta para o app
  const plan = usePlan();
  /** Primeiros passos que faltam: a bolinha coral no sino do cabeçalho. */
  const pendingSteps = usePendingSteps(seller.segment);
  // Tela de planos: abre de qualquer lugar (Conta, avisos de limite, telas bloqueadas)
  const [planScreen, setPlanScreen] = useState<PlanScreen | null>(null);
  useEffect(
    () =>
      onOpenPlans(screen => {
        // Dependente: a assinatura é da empresa (não vê planos nem dados dela)
        if (screen !== 'keep' && getPlan().role === 'dependent') {
          Alert.alert(t('Conta da empresa'), dependentNotice());
          return;
        }
        setPlanScreen(screen);
      }),
    [],
  );
  const showPlans = planScreen !== null;
  useEffect(() => {
    if (!isAuthenticated) return;
    refreshPlan().catch(() => {});
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') refreshPlan().catch(() => {});
    });
    // A loja (App Store ou Google Play) passa a conhecer a pessoa pela conta KEYCON,
    // e o plano muda na tela assim que o servidor grava (compra, renovação, vencimento)
    const userId = Repo.getUserId();
    let stopWatch = () => {};
    if (userId) {
      startBilling(userId).catch(() => {});
      stopWatch = watchPlan(userId);
    }
    return () => {
      sub.remove();
      stopWatch();
    };
  }, [isAuthenticated]);

  // iPhone: cópias de vídeos e arquivos que ficaram de outras vezes saem do disco. Um pouco
  // depois de abrir, para não disputar com a primeira tela
  useEffect(() => {
    const timer = setTimeout(() => {
      const avatar = pendingAvatarUri();
      FileChunk?.sweep?.(avatar ? [avatar] : []).catch(() => {});
    }, 5000);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const stopSync = startAuthSync();
    // Confere a sessão do Supabase (desfaz logins antigos de demonstração)
    restoreSession().then(ok => {
      setIsAuthenticated(ok);
      if (ok)
        pullProfile()
          .then(p => {
            if (!p) return;
            setSeller(p);
            applyProfileLanguages(p);
          })
          .catch(() => {})
          // Foto escolhida ao criar a conta (antes do primeiro login): sobe agora
          .then(() => flushPendingAvatar())
          .then(p => p && setSeller(p))
          .catch(() => {});
    });

    // Renova o token só com o app em primeiro plano (recomendação do Supabase p/ RN)
    supabase.auth.startAutoRefresh();
    const appState = AppState.addEventListener('change', state => {
      if (state === 'active') {
        supabase.auth.startAutoRefresh();
        if (Repo.getUserId()) checkSession().catch(() => {});
      } else supabase.auth.stopAutoRefresh();
    });
    return () => {
      stopSync();
      appState.remove();
    };
  }, []);

  // Se não estiver logado, exibe tela de Autenticação / Criação de Conta
  if (!isAuthenticated) {
    return (
      <SafeAreaView style={styles.root}>
        <AppBackdrop />
        <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />
        <AuthScreen
          onSuccess={() => {
            // Entrou num aparelho: usa o tema que a conta já tinha (o mesmo do Locker web)
            pullTheme()
              .then(saved => {
                if (saved && saved !== Repo.getTheme()) {
                  Repo.setTheme(saved);
                  onThemeChange(saved);
                }
              })
              .catch(() => {});
            setSeller(Repo.getSeller());
            applyProfileLanguages(Repo.getSeller());
            // Foto escolhida ao criar a conta: sobe no primeiro login
            flushPendingAvatar()
              .then(p => p && setSeller(p))
              .catch(() => {});
            setCurrentTab('home');
            setShowTutorial(!Repo.isTutorialSeen());
            setIsAuthenticated(true);
          }}
        />
      </SafeAreaView>
    );
  }

  const openTab = (tab: AppTab, section: AccountSection = 'root', home: HomeSection = 'root') => {
    setPlanScreen(null);
    setProductStart(null);
    setAccountSection(section);
    setHomeSection(home);
    setScheduleClientId(null);
    setCurrentTab(tab);
    setTabVisit(v => v + 1);
  };

  /** Toque num ícone do Início ou da barra. */
  const openApp = (id: HomeAppId) => {
    const tab = APP_TABS[id];
    const section = HOME_SECTIONS[id];
    if (tab) openTab(tab);
    else if (section) openTab('home', 'root', section);
    else if (id === 'tutorial') setShowTutorial(true);
    else if (id === 'plans') openPlans();
  };
  /** Ícone da barra está aberto agora? */
  const isOpen = (id: HomeAppId | 'home') => {
    if (planScreen) return id === 'plans' && planScreen === 'plans';
    // Os áudios (e gravar um) ficam dentro dos Atalhos; os outros submenus do Início não têm
    // ícone na barra: o marcado é o próprio Início
    const inShortcuts = currentTab === 'home' && (homeSection === 'shortcuts' || homeSection === 'audios' || homeSection === 'record');
    if (id === 'home') return currentTab === 'home' && !inShortcuts;
    if (id === 'shortcuts') return inShortcuts;
    return APP_TABS[id] === currentTab;
  };
  // Quem usa a conta da empresa não vê os planos (a assinatura é da empresa)
  const hiddenApps: HomeAppId[] = plan.role === 'dependent' ? ['plans'] : [];

  const navigateFromHome = (target: AppTarget) => {
    if (target === 'catalog') openTab('products');
    else if (target === 'files') openTab('files');
    else if (target === 'keyboard-settings') openTab('profile', 'keyboard');
    else openTab('profile', 'data');
  };

  if (mustChangePassword) {
    return (
      <SafeAreaView style={styles.root}>
        <AppBackdrop />
        <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />
        <NewPasswordScreen
          onDone={() => setMustChangePassword(false)}
          onLogout={() => {
            stopBilling().catch(() => {});
            signOut().catch(() => {});
            setIsAuthenticated(false);
          }}
        />
      </SafeAreaView>
    );
  }

  if (showTutorial) {
    return (
      <SafeAreaView key={language} style={styles.root}>
        <AppBackdrop />
        <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />
        <TutorialScreen
          segment={segment}
          onClose={() => {
            Repo.setTutorialSeen();
            setShowTutorial(false);
            if (!DEMO_MODE && !isKeyboardReadyNow()) setShowActivation(true);
          }}
        />
      </SafeAreaView>
    );
  }

  if (showActivation) {
    return (
      <SafeAreaView key={language} style={styles.root}>
        <AppBackdrop />
        <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />
        <KeyboardActivationScreen onFinish={() => setShowActivation(false)} />
      </SafeAreaView>
    );
  }

  if (museRequest) {
    return (
      <SafeAreaView key={language} style={styles.root}>
        <AppBackdrop />
        <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />
        <MuseAllowScreen
          request={museRequest}
          onDone={() => {
            setMuseRequest(null);
            openTab('home');
          }}
        />
      </SafeAreaView>
    );
  }

  // Fundo cinza escuro chapado (layout novo); a barra de baixo é o `overlay`: flutua por
  // cima das telas
  return (
    <FlatScene
      key={language}
      style={styles.root}
      overlay={
        keyboardOpen ? null : (
        <SafeAreaView style={styles.overlay} pointerEvents="box-none">
          {/* Barra de baixo em liquid glass, por cima das telas: o Início (fixo no começo), os
              ícones escolhidos pela pessoa e Ajustes (fixo no fim), lado a lado; a bolha de vidro
              escorre até o item tocado. Segurar um ícone abre "Personalizar a barra". */}
          <LiquidTabBar
            items={[
              {
                key: 'home',
                testID: 'dock-home',
                label: t('Início'),
                icon: 'casa',
                tint: c => c.primary,
                active: isOpen('home'),
                onPress: () => openTab('home'),
              },
              ...TAB_BAR_APPS.filter(id => !hiddenApps.includes(id)).map(id => {
                const app = homeApp(id);
                return {
                  key: app.id,
                  testID: `dock-${app.id}`,
                  // Na barra, Clientes aparece como CRM (como no teclado)
                  label: id === 'clients' ? 'CRM' : app.label,
                  icon: id === 'files' ? ('foto' as const) : id === 'products' ? ('caixa' as const) : app.icon,
                  tint: app.tint,
                  active: isOpen(app.id),
                  onPress: () => openApp(app.id),
                };
              }),
            ]}
          />
        </SafeAreaView>
        )
      }>
    <SafeAreaView style={styles.fill}>
      <StatusBar barStyle={barStyle} backgroundColor={colors.canvas} />

      {/* Cabeçalho: logotipo KEYCON, avisos (sino) e atalho para a conta */}
      <View style={styles.topHeader}>
        <KeyconLogo size={26} />
        <View style={styles.headerRight}>
          <Pressable
            testID="home-bell"
            style={({ pressed }) => [styles.bell, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel={pendingSteps ? t('Avisos: {count} pendentes', { count: pendingSteps }) : t('Avisos')}
            onPress={() => openTab('home', 'root', 'steps')}>
            <Icon name="sino" size={18} color={colors.text} strokeWidth={1.8} />
            {pendingSteps > 0 && <View style={styles.bellDot} />}
          </Pressable>
          <Pressable
            style={styles.avatar}
            accessibilityLabel={t('Abrir conta')}
            onPress={() => openTab('profile')}>
            <ProfilePhoto uri={seller.avatarUrl} name={seller.name} size={38} />
          </Pressable>
        </View>
      </View>

      {fetchingShare && <StatusBanner testID="share-fetching" text={t('Baixando o arquivo para enviar...')} />}

      {/* Área da Tela Ativa: vai até o fim da tela; a barra de baixo flutua por cima
          e o que rola por trás dela aparece deformado no vidro */}
      <View style={styles.screenBody}>
        {planScreen === 'plans' && <PlansScreen onBack={() => setPlanScreen(null)} />}
        {planScreen === 'keep' && <KeepFilesScreen onBack={() => setPlanScreen(null)} />}
        {planScreen === 'company' && <CompanyScreen onBack={() => setPlanScreen(null)} />}
        {/* Dependente com a assinatura da empresa vencida: acesso parado até ela renovar */}
        {plan.status === 'blocked' && (
          <CompanyBlocked
            company={plan.companyName}
            onLogout={() => {
              stopBilling().catch(() => {});
              signOut().catch(() => {});
              setIsAuthenticated(false);
            }}
          />
        )}
        {/* Escondida (não desmontada) atrás dos planos: ao voltar, a tela está como estava */}
        <View style={showPlans || plan.status === 'blocked' ? styles.hidden : styles.fill}>
        {/* Cada troca de tela entra esmaecendo (animação nativa, não pesa no JS) */}
        <ScreenFade key={`${currentTab}-${tabVisit}`} style={styles.fill}>
        {currentTab === 'home' && (
          <HomeScreen
            key={tabVisit}
            initialSection={homeSection}
            onSection={setHomeSection}
            onNavigate={navigateFromHome}
            onOpenApp={openApp}
            hidden={hiddenApps}
            visible={!showPlans}
          />
        )}
        {/* key: trocar de ramo recarrega a tela com os novos campos */}
        {currentTab === 'products' && (
          <ProductsManagerScreen
            key={`${seller.segment}-${tabVisit}`}
            onBack={() => openTab('home')}
            startNew={productStart}
          />
        )}
        {/* Plano grátis: sem CRM e sem Agenda (os dados do aparelho continuam guardados) */}
        {currentTab === 'clients' && !plan.limits.crm && <PlanLocked feature="crm" />}
        {currentTab === 'clients' && plan.limits.crm && (
          <ClientsScreen
            key={`${seller.segment}-${tabVisit}`}
            onSchedule={lead => {
              openTab('agenda');
              setScheduleClientId(lead.id);
            }}
          />
        )}
        {/* Locker: dentro do app, no mesmo fundo das outras telas */}
        {currentTab === 'files' && (
          <FilesManagerScreen key={tabVisit} />
        )}
        {currentTab === 'agenda' && !plan.limits.agenda && <PlanLocked feature="agenda" />}
        {currentTab === 'agenda' && plan.limits.agenda && <AgendaScreen key={`${tabVisit}-${scheduleClientId ?? ''}`} presetClientId={scheduleClientId} />}
        {currentTab === 'profile' && (
          <ProfileSettingsScreen
            key={tabVisit}
            initialSection={accountSection}
            onProfileChange={p => {
              setSeller(p);
              applyProfileLanguages(p);
            }}
            onThemeChange={onThemeChange}
            onLogout={() => {
              stopBilling().catch(() => {});
              signOut().catch(() => {});
              setIsAuthenticated(false);
            }}
          />
        )}
        </ScreenFade>
        </View>
      </View>

      {/* Primeiro acesso no plano grátis: oferta do teste de 7 dias do Plus (uma vez por conta) */}
      <TrialOffer enabled={!showPlans} />
    </SafeAreaView>
    </FlatScene>
  );
}

const useStyles = makeStyles(colors => ({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs,
    minHeight: 66,
    // Cabeçalho sobre a aurora, sem faixa: o logotipo flutua
    backgroundColor: 'transparent',
  },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  bell: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.scheme === 'dark' ? 'rgba(32, 34, 40, 0.9)' : 'rgba(36, 40, 51, 0.06)',
    borderWidth: 1,
    borderColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(36, 40, 51, 0.08)',
  },
  bellDot: {
    position: 'absolute',
    top: -1,
    right: -1,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.canvas,
  },
  pressed: { opacity: 0.7 },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    ...onCoralText,
    color: colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  hidden: { display: 'none' },
  fill: { flex: 1 },
  screenBody: {
    flex: 1,
    // Teclado KEYCON em tela grande (Agenda, CRM) dentro do próprio app: a área das telas
    // chegava a altura 0 e o Android tira o foco de um campo dentro de uma caixa de tamanho
    // 0, fechando o teclado. Com um mínimo, o campo segue em foco (o teclado cobre o resto).
    minHeight: 160,
  },
  /** A barra flutua no pé da tela, por cima do conteúdo. */
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
}));
