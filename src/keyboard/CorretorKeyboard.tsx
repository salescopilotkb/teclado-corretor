/**
 * CorretorKeyboard.tsx — Componente RAIZ do teclado KEYCON.
 * Menu SEMPRE VISÍVEL no topo do teclado: logotipo e ícone do teclado de
 * letras (fixo) em cima; embaixo Arquivos, Produtos, Atalhos, Agenda, CRM e
 * Mais, na ordem que o usuário escolher (segurar e arrastar).
 */
import { t } from '../i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Dimensions, Platform, Pressable, Text, View } from 'react-native';
import { canTranslate } from '../native/Translator';
import { VoiceTyping } from '../native/VoiceTyping';
import { isCopied, KeyboardBridge } from '../native/KeyboardBridge';
import { applyKeyboardSettings } from './keyboardSettings';
import { isLiteMode, refreshLiteMode, runWhenIdle } from './utils/idle';
import { measureMemory } from './utils/keyboardPerf';
import { useLiteMode } from './hooks/useLiteMode';
import { keyboardBack, useKeyboardBack } from '../navigation/back';
import type { AppLinkRequest } from '../navigation/appLink';
import type { CopiedResult, HeightMode } from '../native/KeyboardBridge';
import { LoginRequiredPanel } from './components/LoginRequiredPanel';
import { Repo, storage } from '../storage/storage';
import type { CRMLead, KeyboardData, MainSystemTab, MediaKind, MenuTab, SellerProfile, ThemePreference } from '../types';
import { pushProfile } from '../services/auth';
import { onLockerChange, pullLocker, startLockerSync } from '../files/locker';
import { onCompanyProductsChange, pullCompanyProducts, startCompanySync } from '../company/companySync';
import { onCloudBackupChange, pullCloudBackup, startCloudBackup } from '../sync/cloudBackup';
import { keyboardView } from '../files/files';
import { FilesTab } from './components/FilesTab';
import { KeyboardAgenda } from './components/KeyboardAgenda';
import { PlanLockedPanel } from './components/PlanLockedPanel';
import { DictationBar } from './components/DictationBar';
import { refreshPlan } from '../plans/plan';
import { usePlan } from '../plans/usePlan';
import { KeyboardCRM } from './components/KeyboardCRM';
import { MoreTab } from './components/MoreTab';
import type { MoreAction } from './components/MoreTab';
import { KeyboardSizeContext } from './components/ResizeHandle';
import { CompactKeyboardContext, isCompactSize } from './hooks/useCompactKeyboard';
import type { KeyboardSizeState } from './components/ResizeHandle';
import { isProductFormOpen, ProductsTab } from './components/ProductsTab';
import { ShortcutsTab } from './components/ShortcutsTab';
import { KeyconPopup } from './components/KeyconPopup';
import { MENU_ANIMATION_MS, MENU_FADE_MS, MenuToggleContext } from './components/MenuToggle';
import { menuTopAdjust, SystemMenuBar } from './components/SystemMenuBar';
import { TranslatePanel } from './components/TranslatePanel';
import { closeFieldPopup } from './components/fieldPopup';
import { TypingKeyboard } from './components/TypingKeyboard';
import { ConfirmBox } from './components/KeyboardButtons';
import { Icon, type IconName } from './components/Icon';
import { Aurora } from './components/Glass';
import { useKeyboardData } from './hooks/useKeyboardData';
import { buildLexicon } from './typing/lexicon';
import { useLanguage } from '../i18n/useLanguage';
import { applyProfileLanguages } from '../i18n/profile';
import { getSegment } from '../segments/segments';
import { makeStyles, radius, ThemeProvider, useColors } from './theme';
import { DEMO_MODE } from '../config/demo';
import { canOpenInApp, openInApp } from './utils/openInApp';

/** Tamanho do teclado (usado fora do componente pela tradução). */
/** Abas do menu recolhidas pela setinha (fica gravado) e a altura da linha delas, para o teclado encolher certo. */
const MENU_HIDDEN_KEY = 'keyboard.menuHidden';

function setHeightModeNow(mode: HeightMode) {
  KeyboardBridge.setHeightMode(mode).catch(() => {});
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * iPhone: o teclado copia o arquivo e a pessoa cola no campo da conversa. O aviso
 * fica num cartão até ela tocar em Entendi (um aviso rápido passava sem ser lido
 * e a foto do produto ficava para trás).
 */
const PASTE_HINT_MS = 90000;

interface PasteHint {
  title: string;
  body: string;
  /** Só um aviso (com este desenho), não há o que colar: sem a seta e sem o "Não avisar novamente". */
  notice?: IconName;
  /** A saída pelo app KEYCON (o "Colar" não apareceu, ou o vídeo é pesado demais para o teclado). */
  action?: { label: string; request: AppLinkRequest };
}

/** iPhone: andamento do envio (baixar o arquivo, preparar o vídeo), de 0 a 100. */
interface MediaProgress {
  phase: 'download' | 'optimize';
  pct: number;
}
/** Uma foto baixa num instante: a barra só aparece quando demora mais que isto. */
const PROGRESS_AFTER_MS = 700;
/** Sem andamento nenhum (a internet não responde): a barra aparece assim mesmo, para dar para cancelar. */
const SILENT_AFTER_MS = 3000;

/** iPhone: a pessoa tocou em Cancelar no envio. */
const wasCancelled = (error: unknown) => (error as { code?: string } | null)?.code === 'E_CANCELLED';
/** iPhone: o teclado não tem memória para preparar este vídeo; só o app KEYCON prepara. */
const isTooHeavy = (error: unknown) => (error as { code?: string } | null)?.code === 'E_MEMORY';

/** iPhone: falhou depois de o envio começar (e não por falta do Acesso Total, por exemplo). */
const isLateFailure = (error: unknown) => (error as { code?: string } | null)?.code === 'E_COPY';

/** O motivo da falha e, com vários arquivos, qual deles falhou. */
function failureText(error: unknown, total: number): string {
  const reason = t(describeError(error));
  const n = (error as { userInfo?: { file?: number } | null } | null)?.userInfo?.file;
  return n && total > 1 ? t('Arquivo {n} de {total}: {reason}', { n, total, reason }) : reason;
}

/** Garante ponto final para juntar duas frases no aviso. */
function sentence(text: string): string {
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

// Erros JS não tratados também vão para o diagnóstico nativo do teclado.
// O tratamento padrão do React Native continua sendo chamado.
// (ErrorUtils não existe na versão web de testes.)
if (typeof ErrorUtils !== 'undefined') {
  const defaultErrorHandler = ErrorUtils.getGlobalHandler();
  ErrorUtils.setGlobalHandler((error, isFatal) => {
    KeyboardBridge.reportError(`${isFatal ? '[fatal] ' : ''}${describeError(error)}`);
    defaultErrorHandler(error, isFatal);
  });
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: string | null;
}

class KeyboardErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { hasError: true, error: describeError(error) };
  }

  componentDidCatch(error: unknown) {
    KeyboardBridge.reportError(describeError(error));
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorFallback
          message={this.state.error}
          onRetry={() => this.setState({ hasError: false })}
        />
      );
    }
    return this.props.children;
  }
}

function ErrorFallback({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  const styles = useStyles();
  return (
    <View style={[styles.root, styles.errorContainer]}>
      <Text style={styles.errorTitle}>{t('KEYCON')}</Text>
      <Text style={styles.errorSubtitle}>{message || t('Erro ao inicializar visualização')}</Text>
      <Text style={styles.errorButton} onPress={onRetry}>
        {t('Tentar novamente')}</Text>
    </View>
  );
}

interface ContentProps {
  data: KeyboardData;
  /** Mesmo login do app (armazenamento compartilhado). */
  loggedIn: boolean;
  onThemeChange: (theme: ThemePreference) => void;
  onDataChanged: () => void;
}

function CorretorKeyboardContent({ data, loggedIn, onThemeChange, onDataChanged }: ContentProps) {
  // Locker: com login, os Arquivos sincronizam com a nuvem (e chegam na hora o que
  // mudou no app, em outro aparelho ou no Locker web); ao abrir o teclado, confere de novo
  useEffect(() => {
    if (!loggedIn) return;
    const stop = startLockerSync();
    const offChange = onLockerChange(onDataChanged);
    // Funcionário: os produtos e o Locker da empresa chegam sozinhos
    const stopCompany = startCompanySync();
    const offCompany = onCompanyProductsChange(onDataChanged);
    // Produtos, atalhos, agenda e clientes: o que for cadastrado aqui também vai para a nuvem
    const stopBackup = startCloudBackup();
    const offBackup = onCloudBackupChange(onDataChanged);
    runWhenIdle('planRefresh', () => refreshPlan().catch(() => {}), 1500);
    // Ao abrir, a pessoa vai digitar: confere a nuvem e o plano só quando ela parar
    // (essas conferências leem e comparam todos os dados e seguravam as primeiras teclas)
    const offShow = KeyboardBridge.onKeyboardShow(() => {
      runWhenIdle(
        'keyboardShowSync',
        () => {
          pullLocker().catch(() => {});
          pullCloudBackup().catch(() => {});
          pullCompanyProducts().catch(() => {});
          // O plano pode ter mudado no app (compra, vencimento)
          refreshPlan().catch(() => {});
        },
        isLiteMode() ? 4000 : 1500,
      );
    });
    return () => {
      stop();
      offChange();
      stopCompany();
      offCompany();
      stopBackup();
      offBackup();
      offShow();
    };
  }, [loggedIn, onDataChanged]);
  // Avisa o app que o teclado está ativo (no iPhone, o app só sabe por aqui)
  useEffect(() => {
    const seen = () => {
      Repo.markKeyboardSeen();
      // iPhone: memória do teclado e o limite (aparece em Configurações do teclado, no app)
      measureMemory();
    };
    seen();
    return KeyboardBridge.onKeyboardShow(seen);
  }, []);
  useLanguage();
  const styles = useStyles();
  const colors = useColors();
  const plan = usePlan();
  // Android 15+: a faixa embaixo do teclado (atrás da barra de navegação) na cor do teclado
  const canvas = useColors().canvas;
  useEffect(() => {
    KeyboardBridge.setKeyboardBackground(canvas);
    // A view do teclado pode ser criada depois (primeira abertura, celular girado)
    return KeyboardBridge.onKeyboardShow(() => KeyboardBridge.setKeyboardBackground(canvas));
  }, [canvas]);
  // Dependente com a assinatura da empresa vencida: a área de vendas fica pausada (o ABC continua)
  const salesOpen = loggedIn && plan.status !== 'blocked';

  useEffect(() => {
    applyProfileLanguages(data.seller);
  }, [data.seller]);
  // O teclado sempre abre no teclado de letras (ABC)
  const [tab, setTab] = useState<MainSystemTab>('keyboard');
  const [toast, setToast] = useState<string | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** iPhone: cartão "copiado, agora cole" (fica até Entendi). */
  const [pasteHint, setPasteHint] = useState<PasteHint | null>(null);
  /** "Não avisar novamente" marcado (vale a partir do próximo envio). */
  const [pasteHintOff, setPasteHintOff] = useState(false);
  const pasteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [mediaProgress, setMediaProgress] = useState<MediaProgress | null>(null);
  /** Evita disparar vários downloads ao tocar repetidas vezes. */
  const sending = useRef(false);
  /** Última aba da área de vendas — o botão do teclado volta para ela. */
  const lastSalesTab = useRef<MainSystemTab>('products');
  const segment = getSegment(data.seller.segment);
  /** Muda a cada campo novo: a aba Mais volta ao menu (o teclado já voltou ao tamanho normal). */
  const [moreVisit, setMoreVisit] = useState(0);
  /** Ordem dos botões do menu (mesmo armazenamento do app). */
  const [menuOrder, setMenuOrder] = useState<MenuTab[]>(() => Repo.getMenuOrder());
  /** Celular fraco ou em economia de bateria: sem enfeites (ver utils/idle). */
  const lite = useLiteMode();
  /** Teclado baixo e largo (celular deitado): layout compacto (ver useCompactKeyboard). */
  const [compact, setCompact] = useState(false);
  /** Tradução simultânea aberta (painel por cima do conteúdo). */
  const [translating, setTranslating] = useState(false);
  /** Ditado por voz ligado: a faixa "Ouvindo…" acima das teclas de letras. */
  const [dictating, setDictating] = useState(false);
  /** Tocou no 🌐 do menu: pergunta antes de sair do KEYCON. */
  const [confirmSwitch, setConfirmSwitch] = useState(false);
  /** Janela do KEYCON aberta (tocar no K do menu). */
  const [popupOpen, setPopupOpen] = useState(false);
  /** CRM → "Agendar": a agenda abre já com o cliente. */
  const [scheduleFor, setScheduleFor] = useState<CRMLead | null>(null);
  /** "Novo" cliente na Agenda: o CRM abre no cadastro e devolve para a Agenda. */
  const [crmForAgenda, setCrmForAgenda] = useState(false);
  /**
   * Abas do menu recolhidas pela setinha (antes do logotipo): fica a linha de cima e as
   * letras, e o teclado encolhe a altura das abas (em apps como o Instagram, o teclado
   * grande cobria a caixa da mensagem).
   */
  const [menuHidden, setMenuHidden] = useState(() => KeyboardBridge.canHideMenu && storage.getBoolean(MENU_HIDDEN_KEY) === true);
  const menuHiddenRef = useRef(menuHidden);
  menuHiddenRef.current = menuHidden;
  const compactRef = useRef(compact);
  compactRef.current = compact;

  const setExpanded = useCallback((expanded: boolean) => {
    KeyboardBridge.setExpanded(expanded).catch(() => {});
  }, []);

  // Agenda e CRM: teclado em tela grande, sobre a conversa
  const translatingRef = useRef(false);
  translatingRef.current = translating;
  // Tradução: só a faixa a mais sobre o teclado; a conversa e o campo dela ficam à vista
  useEffect(() => {
    if (!translating) return;
    setHeightModeNow('translate');
    const off = KeyboardBridge.onKeyboardShow(() => setHeightModeNow('translate'));
    return () => {
      off();
      // Fechou a tradução: volta ao tamanho da seção que estava aberta
      setHeightModeNow(bigRef.current ? 'expanded' : 'normal');
    };
  }, [translating]);

  const big = tab === 'agenda' || tab === 'crm';
  const bigRef = useRef(big);
  bigRef.current = big;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  /** Locker no teclado: só as pastas e arquivos marcados para o teclado. */
  const keyboardFiles = useMemo(() => keyboardView(data.files), [data.files]);

  // Altura atual e limites do teclado, para a barrinha de puxar (ResizeHandle).
  // Os limites mudam ao girar o celular: relê a cada vez que o teclado abre
  // offset: a gaveta (Agenda, CRM) desce a área das abas junto com o dedo
  const keyboardSize = useMemo<KeyboardSizeState>(
    () => ({ current: { height: 350, normal: 350, max: 700 }, offset: new Animated.Value(0) }),
    [],
  );
  useEffect(() => {
    // Tamanho das teclas e idiomas (Configurações do teclado) antes de medir a altura
    const read = () =>
      // Economia de bateria pode ter sido ligada com o teclado fechado
      Promise.all([applyKeyboardSettings(), refreshLiteMode()])
        .then(() => KeyboardBridge.getKeyboardHeights())
        .then(h => {
          keyboardSize.current.normal = h.normal;
          keyboardSize.current.max = h.max;
        })
        .catch(() => {});
    read();
    return KeyboardBridge.onKeyboardShow(read);
  }, [keyboardSize]);
  /**
   * Altura do topo: com as abas recolhidas, a altura delas a menos (deitado, as abas
   * dividem a linha com os botões e nada muda). As letras ficam do mesmo tamanho.
   */
  const applyTopAdjust = useCallback(() => {
    if (!KeyboardBridge.canHideMenu) return;
    KeyboardBridge.setTopAdjust(menuTopAdjust(menuHiddenRef.current, compactRef.current))
      .then(() => KeyboardBridge.getKeyboardHeights())
      .then(h => {
        keyboardSize.current.normal = h.normal;
        keyboardSize.current.max = h.max;
      })
      .catch(() => {});
  }, [keyboardSize]);
  useEffect(() => {
    // Recolhendo pela setinha: o menu esmaece primeiro e só depois o teclado encolhe, de
    // uma vez (Android e iPhone). Mudar a altura a cada quadro fazia o teclado E o app de
    // trás (a conversa) se refazerem umas 16 vezes por animação: era o que agarrava.
    if (menuHidden && menuMotionTimer.current) {
      const id = setTimeout(applyTopAdjust, MENU_FADE_MS);
      return () => clearTimeout(id);
    }
    applyTopAdjust();
    return undefined;
  }, [applyTopAdjust, menuHidden, compact]);
  useEffect(() => KeyboardBridge.onKeyboardShow(applyTopAdjust), [applyTopAdjust]);
  /**
   * Recolher/expandir sem recalcular o teclado a cada quadro: as teclas ficam travadas na
   * altura de agora (que é a mesma antes e depois) e só a área do menu acompanha a altura
   * do teclado, que muda uma vez só. O menu desliza e esmaece na animação nativa.
   * Terminada a animação, tudo volta ao normal (mesmos números, nada pula).
   */
  const contentHeight = useRef(0);
  const [menuMotion, setMenuMotion] = useState<number | null>(null);
  const menuMotionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (menuMotionTimer.current) clearTimeout(menuMotionTimer.current);
  }, []);
  const toggleMenu = useCallback(() => {
    const next = !menuHiddenRef.current;
    storage.set(MENU_HIDDEN_KEY, next);
    if (!compactRef.current && contentHeight.current > 0) {
      setMenuMotion(contentHeight.current);
      if (menuMotionTimer.current) clearTimeout(menuMotionTimer.current);
      menuMotionTimer.current = setTimeout(() => {
        menuMotionTimer.current = null;
        setMenuMotion(null);
      }, (next ? MENU_FADE_MS : 0) + MENU_ANIMATION_MS + 160);
    }
    setMenuHidden(next);
  }, []);
  // Escondeu o menu: fica só o teclado de letras (sem seção, tradução ou pergunta abertas)
  useEffect(() => {
    if (!menuHidden) return;
    setTab('keyboard');
    setTranslating(false);
    setConfirmSwitch(false);
  }, [menuHidden]);

  /**
   * A barrinha passou da altura mínima (ou a gaveta foi puxada para baixo): volta ao
   * teclado de letras com um leve bounce (entra um pouco abaixo e assenta).
   */
  const collapseToKeyboard = useCallback(() => {
    setTab('keyboard');
    keyboardSize.offset.setValue(22);
    Animated.spring(keyboardSize.offset, { toValue: 0, friction: 4, tension: 90, useNativeDriver: true }).start();
  }, [keyboardSize]);
  useEffect(() => {
    if (!big) return;
    setExpanded(true);
    // Fechou e reabriu o teclado na Agenda/CRM: o Android volta ao tamanho normal ao
    // fechar, então pede a tela grande de novo (senão a aba abre cortada)
    const off = KeyboardBridge.onKeyboardShow(() => {
      if (!translatingRef.current) setExpanded(true);
    });
    // Saiu da Agenda/CRM: volta ao normal (antes de a próxima seção pedir o tamanho dela)
    return () => {
      off();
      setExpanded(false);
    };
  }, [big, setExpanded]);
  const setHeightMode = useCallback((mode: HeightMode) => {
    KeyboardBridge.setHeightMode(mode).catch(() => {});
  }, []);

  /**
   * Configurações do Mais (ramo, idioma, onde vende): grava no aparelho na hora
   * (o teclado já muda) e manda para a nuvem em segundo plano, como no app.
   */
  const saveProfile = useCallback(
    (profile: SellerProfile) => {
      Repo.setSeller(profile);
      onDataChanged();
      pushProfile(profile).catch(() => {
        // Sem internet: fica salvo neste aparelho e sobe na próxima vez que o app salvar o perfil
      });
    },
    [onDataChanged],
  );

  // A ordem das abas pode ter mudado no app (Configurações do teclado) com o teclado fechado
  useEffect(
    () =>
      KeyboardBridge.onKeyboardShow(() => {
        const saved = Repo.getMenuOrder();
        setMenuOrder(cur => (cur.join() === saved.join() ? cur : saved));
      }),
    [],
  );

  const reorderMenu = useCallback((order: MenuTab[]) => {
    Repo.setMenuOrder(order);
    setMenuOrder(order);
  }, []);

  // Ao fechar o teclado, a próxima abertura começa no teclado de letras e a aba
  // Mais volta ao menu inicial. Exceções: a galeria/câmera do próprio teclado
  // abriu, ou estava na Agenda, no CRM ou no cadastro de produto — ao voltar,
  // continua onde estava (o ProductsTab pede a tela grande de novo)
  useEffect(
    () =>
      KeyboardBridge.onKeyboardHide(e => {
        if (KeyboardBridge.isPickingMedia() || bigRef.current) return;
        if (tabRef.current === 'products' && isProductFormOpen()) return;
        setTranslating(false);
        setConfirmSwitch(false);
        // iPhone, `replaced`: o teclado continua na tela, com o cartão que acabou de aparecer
        if (!e?.replaced) setPasteHint(null);
        setTab('keyboard');
        setScheduleFor(null);
        setCrmForAgenda(false);
        setMoreVisit(v => v + 1);
      }),
    [],
  );

  // Tocou no campo de mensagem do app (ex.: WhatsApp): volta ao teclado de letras,
  // de qualquer tela. O cadastro de produto aberto fica guardado (volta ao abrir
  // Produtos). Na tradução, o toque só troca onde se digita (TranslatePanel).
  useEffect(
    () =>
      KeyboardBridge.onFocusDeviceField(() => {
        if (translatingRef.current) return;
        setConfirmSwitch(false);
        setTab('keyboard');
        setScheduleFor(null);
        setCrmForAgenda(false);
        setMoreVisit(v => v + 1);
      }),
    [],
  );

  // "Voltar" do celular (botão ou gesto): o Android só entrega ao teclado quando
  // alguma tela daqui tem para onde voltar; sem nenhuma, o teclado fecha como sempre
  useEffect(() => {
    const offEnabled = keyboardBack.onChange(enabled => KeyboardBridge.setBackEnabled(enabled));
    const offPress = KeyboardBridge.onBackPressed(() => {
      keyboardBack.handle();
    });
    return () => {
      offEnabled();
      offPress();
    };
  }, []);

  useEffect(() => {
    KeyboardBridge.notifyReady();
    // Dicionário das sugestões pronto antes da 1ª tecla (leva ~0,1 s, uma vez)
    const t = setTimeout(buildLexicon, 300);
    return () => clearTimeout(t);
  }, []);

  /**
   * iPhone: um envio pode terminar (ou falhar) com o teclado fechado, enquanto a pessoa lê a
   * conversa. O tempo do aviso só corre com ele aberto: senão, ela voltava e não via nada.
   */
  const hidden = useRef(false);
  const startOnShow = useRef<(() => void) | null>(null);
  const whenShown = useCallback((start: () => void) => {
    startOnShow.current = hidden.current ? start : null;
    if (!hidden.current) start();
  }, []);
  useEffect(() => {
    if (!KeyboardBridge.isIosKeyboard) return undefined;
    const offHide = KeyboardBridge.onKeyboardHide(e => {
      if (!e?.replaced) hidden.current = true;
    });
    const offShow = KeyboardBridge.onKeyboardShow(() => {
      hidden.current = false;
      startOnShow.current?.();
      startOnShow.current = null;
    });
    return () => {
      offHide();
      offShow();
    };
  }, []);

  const showToast = useCallback(
    (msg: string, durationMs = 1200) => {
      // Um aviso novo (outro envio) tira o cartão de colar
      if (pasteTimer.current) clearTimeout(pasteTimer.current);
      setPasteHint(null);
      setToast(msg);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      Animated.timing(toastOpacity, { toValue: 1, duration: 120, useNativeDriver: true }).start();
      whenShown(() => {
        toastTimer.current = setTimeout(() => {
          Animated.timing(toastOpacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(() =>
            setToast(null),
          );
        }, durationMs);
      });
    },
    [toastOpacity, whenShown],
  );

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    if (pasteTimer.current) clearTimeout(pasteTimer.current);
  }, []);

  const hidePasteHint = useCallback(() => {
    if (pasteTimer.current) clearTimeout(pasteTimer.current);
    setPasteHint(null);
  }, []);

  /** O cartão no topo do teclado, no lugar do aviso rápido. */
  const showCard = useCallback(
    (hint: PasteHint) => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
      toastOpacity.setValue(0);
      setToast(null);
      if (pasteTimer.current) clearTimeout(pasteTimer.current);
      setPasteHintOff(Repo.isPasteHintOff());
      setPasteHint(hint);
      whenShown(() => {
        pasteTimer.current = setTimeout(() => setPasteHint(null), PASTE_HINT_MS);
      });
    },
    [toastOpacity, whenShown],
  );

  /**
   * Arquivo copiado (iPhone): o teclado não pode pôr foto, áudio nem vídeo na conversa, então
   * a pessoa cola no campo, sem sair de lá. O cartão mostra como e oferece a saída pelo app
   * KEYCON para quando o "Colar" não aparece (o app da conversa não aceita o tipo): ele só
   * abre se a PESSOA tocar no botão, nunca sozinho.
   *   original: "como arquivo", os bytes como estão no Locker.
   */
  const showPasteHint = useCallback(
    (result: CopiedResult, title: string, body: string, urls: string[], original?: boolean) => {
      const large = result === 'copied-large';
      // "Não avisar novamente": só um aviso rápido de que copiou
      if (Repo.isPasteHintOff() && !large) {
        showToast(title, 2000);
        return;
      }
      showCard({
        title,
        body:
          large && canOpenInApp
            ? t('Toque e segure no campo da mensagem e escolha Colar. O arquivo é grande: se o Colar não aparecer, toque em Enviar pelo KEYCON.')
            : body,
        action: { label: t('Não apareceu Colar? Enviar pelo KEYCON'), request: { action: { type: 'share', urls, original } } },
      });
    },
    [showCard, showToast],
  );

  /** O vídeo que o teclado não tem memória para preparar (iPhone): explica e oferece o app. */
  const showTooHeavy = useCallback(
    (body: string) =>
      showCard({
        title: t('Abra o KEYCON para preparar este vídeo'),
        body,
        notice: 'video',
        action: { label: t('Abrir o KEYCON'), request: { tab: 'files' } },
      }),
    [showCard],
  );

  // O iPhone fechou o teclado no meio de um envio (faltou memória, ou a pessoa saiu do app): diz o que fazer
  useEffect(() => {
    KeyboardBridge.takeUnfinishedVideo()
      .then(left => {
        if (left === 'memory') {
          showTooHeavy(
            t('Este vídeo é pesado demais para o teclado preparar. Abra o app KEYCON e deixe aberto até ele avisar que o vídeo está pronto.'),
          );
        } else if (left === 'again') {
          showCard({
            title: t('O vídeo não ficou pronto'),
            body: t('O iPhone fechou o teclado no meio. Toque no vídeo de novo: ele já está baixado.'),
            notice: 'video',
          });
        } else if (left === 'stopped') {
          showCard({
            title: t('O envio não terminou'),
            body: t('O iPhone fechou o teclado no meio. Toque no arquivo de novo: ele continua de onde parou.'),
            notice: 'info',
          });
        }
      })
      .catch(() => {});
  }, [showCard, showTooHeavy]);

  /** Não deu para enviar: o motivo (nunca um link no lugar do arquivo). */
  const showFailure = useCallback(
    (error: unknown, total = 1) => {
      const text = failureText(error, total);
      if (isTooHeavy(error)) showTooHeavy(text);
      else showToast(text, wasCancelled(error) ? undefined : 4500);
    },
    [showToast, showTooHeavy],
  );

  const togglePasteHintOff = useCallback(() => {
    setPasteHintOff(off => {
      Repo.setPasteHintOff(!off);
      return !off;
    });
  }, []);

  const insert = useCallback(
    async (text: string) => {
      try {
        const ok = await KeyboardBridge.insertText(text);
        showToast(ok ? t('Inserido') : t('Campo indisponível'));
      } catch {
        showToast(t('Não foi possível inserir'));
      }
    },
    [showToast],
  );

  /**
   * iPhone: mostra a porcentagem e o Cancelar enquanto o teclado baixa o arquivo e prepara o
   * vídeo. Para de ouvir antes do resultado: um andamento atrasado não cobre o cartão de colar.
   */
  const withProgress = useCallback(async <T,>(work: () => Promise<T>): Promise<T> => {
    const start = Date.now();
    let shown = false;
    let now: MediaProgress = { phase: 'download', pct: 0 };
    const show = () => {
      // Troca o "Baixando..." pela barra; os avisos que vierem depois ficam
      if (!shown) setToast(null);
      shown = true;
      setMediaProgress(now);
    };
    const stop = KeyboardBridge.onMediaProgress(({ phase, progress }) => {
      now = { phase, pct: Math.round(progress * 100) };
      if (phase === 'download' && Date.now() - start < PROGRESS_AFTER_MS) return;
      show();
    });
    const silent = KeyboardBridge.isIosKeyboard ? setTimeout(() => !shown && show(), SILENT_AFTER_MS) : undefined;
    try {
      return await work();
    } finally {
      stop();
      clearTimeout(silent);
      setMediaProgress(null);
    }
  }, []);

  /**
   * Foto direto na conversa (mesmo recurso dos GIFs do Gboard); no iPhone, copia para
   * colar. Se não der, avisa o motivo: nunca manda um link no lugar da foto.
   */
  const sendImage = useCallback(
    async (url: string, title: string) => {
      if (sending.current) {
        showToast(t('Aguarde o envio anterior'));
        return;
      }
      sending.current = true;
      showToast(t('Baixando foto...'), 30000);
      try {
        const result = await withProgress(() => KeyboardBridge.commitImage(url, title));
        if (result === 'sent') {
          showToast(t('Foto enviada para a conversa'));
          return;
        }
        if (isCopied(result)) {
          showPasteHint(result, t('Foto copiada: agora cole na conversa'), t('Toque e segure no campo da mensagem, aqui em cima, e escolha Colar.'), [url]);
          return;
        }
        // Android, app que não recebe foto pelo teclado: vai o ARQUIVO pelo compartilhamento
        // (nunca um link no lugar da foto)
        const shared = await KeyboardBridge.shareMedia([url]).catch(() => null);
        if (shared) {
          showToast(t('Escolha a conversa para enviar'), 2500);
          return;
        }
        showToast(result === 'unsupported' ? t('Este app não recebe fotos pelo teclado') : t('O app recusou a foto'), 4000);
      } catch (e) {
        showFailure(e);
      } finally {
        sending.current = false;
      }
    },
    [showToast, showPasteHint, showFailure, withProgress],
  );

  /**
   * Áudio, vídeo e várias fotos: baixa e abre o compartilhamento do Android
   * (direto no app em foco, quando possível); no iPhone, copia para colar. Se não der,
   * avisa o motivo: nunca manda um link no lugar do arquivo.
   */
  const shareMedia = useCallback(
    async (urls: string[], kind?: MediaKind) => {
      if (sending.current) {
        showToast(t('Aguarde o envio anterior'));
        return;
      }
      sending.current = true;
      showToast(urls.length > 1 ? t('Baixando {length} arquivos...', { length: urls.length }) : t('Baixando arquivo...'), 60000);
      try {
        const result = await withProgress(() => KeyboardBridge.shareMedia(urls));
        if (isCopied(result)) {
          if (kind === 'audio') {
            // Muitos apps de conversa não aceitam colar áudio: o cartão já oferece o app
            showPasteHint(
              result,
              t('Áudio copiado: agora cole na conversa'),
              t('Toque e segure no campo da mensagem e escolha Colar. Se o Colar não aparecer, este app não aceita áudio colado: toque em Enviar pelo KEYCON.'),
              urls,
            );
          } else {
            showPasteHint(
              result,
              urls.length > 1
                ? t('Arquivos copiados: agora cole na conversa')
                : kind === 'video'
                  ? t('Vídeo copiado: agora cole na conversa')
                  : t('Arquivo copiado: agora cole na conversa'),
              t('Toque e segure no campo da mensagem, aqui em cima, e escolha Colar.'),
              urls,
            );
          }
        } else showToast(t('Escolha a conversa para enviar'), 2500);
      } catch (e) {
        showFailure(e, urls.length);
      } finally {
        sending.current = false;
      }
    },
    [showToast, showPasteHint, showFailure, withProgress],
  );

  /**
   * Locker: fotos e vídeos como ARQUIVO (documento), na qualidade original. No iPhone
   * vão copiados (os bytes originais) para colar.
   */
  const shareFiles = useCallback(
    async (urls: string[], names: string[]) => {
      if (sending.current) {
        showToast(t('Aguarde o envio anterior'));
        return;
      }
      sending.current = true;
      showToast(urls.length > 1 ? t('Baixando {length} arquivos...', { length: urls.length }) : t('Baixando arquivo...'), 60000);
      try {
        const result = await withProgress(() => KeyboardBridge.shareAsFiles(urls, names));
        if (isCopied(result)) {
          showPasteHint(
            result,
            urls.length > 1 ? t('Arquivos copiados: agora cole na conversa') : t('Arquivo copiado: agora cole na conversa'),
            t('Toque e segure no campo da mensagem, aqui em cima, e escolha Colar.'),
            urls,
            true,
          );
        } else showToast(t('Vai como arquivo, na qualidade original'), 2500);
      } catch (e) {
        showFailure(e, urls.length);
      } finally {
        sending.current = false;
      }
    },
    [showToast, showPasteHint, showFailure, withProgress],
  );

  /** Agenda e CRM: enviou para a conversa, volta ao teclado de letras e mostra a conversa. */
  const sendAndClose = useCallback(
    (text: string) => {
      insert(text);
      setScheduleFor(null);
      setCrmForAgenda(false);
      setTab('keyboard');
    },
    [insert],
  );

  /**
   * Foto com o texto de legenda (ficha do produto): no WhatsApp vão juntos,
   * numa mensagem só — a pessoa só escolhe a conversa. Se não der para
   * compartilhar, insere o texto (sem a foto) e avisa.
   */
  const shareWithCaption = useCallback(
    async (urls: string[], caption: string) => {
      if (sending.current) {
        showToast(t('Aguarde o envio anterior'));
        return;
      }
      sending.current = true;
      showToast(t('Baixando foto...'), 60000);
      try {
        const result = await withProgress(() => KeyboardBridge.shareWithCaption(urls, caption));
        if (isCopied(result)) {
          // iPhone: o texto entrou no toque; a foto vai copiada e falta colar (pelo app também
          // vai só a foto). O cartão não fala do texto: a pessoa pode já ter mandado
          showPasteHint(
            result,
            t('Agora cole a foto do produto'),
            t('Toque e segure no campo da mensagem, aqui em cima, e escolha Colar.'),
            urls,
          );
        } else if (DEMO_MODE) {
          // Versão web: a conversa de teste já recebeu a foto com o texto
          showToast(t('Foto e texto enviados na conversa'), 2000);
        } else showToast(t('Escolha a conversa: a foto vai com o texto, numa mensagem só'), 3500);
      } catch (e) {
        if (wasCancelled(e) || isTooHeavy(e)) {
          showFailure(e, urls.length);
          return;
        }
        const reason = failureText(e, urls.length);
        // iPhone: o texto entrou no toque, antes de a foto baixar
        const ok = isLateFailure(e) || (await KeyboardBridge.insertText(caption).catch(() => false));
        showToast(ok ? t('{v} Texto inserido sem a foto.', { v: sentence(reason) }) : reason, 4000);
      } finally {
        sending.current = false;
      }
    },
    [showToast, showPasteHint, showFailure, withProgress],
  );

  // O botão do teclado alterna entre a área de vendas e o teclado de letras (como no simulador).
  // A troca para outro teclado do sistema (Gboard etc.) fica na tecla 🌐.
  const handleTabChange = useCallback((newTab: MainSystemTab) => {
    setPopupOpen(false);
    setScheduleFor(null);
    setCrmForAgenda(false);
    setConfirmSwitch(false);
    // Ir para outra seção encerra o ditado (ele escreve na conversa, com as letras à vista)
    if (newTab !== 'keyboard') setDictating(false);
    // Tocar no menu fecha a tradução (o ícone do teclado volta para as letras)
    if (translatingRef.current) {
      setTranslating(false);
      if (newTab === 'keyboard') {
        setTab('keyboard');
        return;
      }
    }
    setTab(current => {
      if (newTab === 'keyboard' && current === 'keyboard') return lastSalesTab.current;
      if (newTab !== 'keyboard') lastSalesTab.current = newTab;
      return newTab;
    });
  }, []);

  // Numa seção (Produtos, Arquivos, Atalhos...), o "voltar" do celular volta ao teclado de letras.
  // As subtelas de cada seção ficam por cima e voltam antes (cabeçalho, busca, pasta)
  useKeyboardBack(() => handleTabChange('keyboard'), tab !== 'keyboard' && !translating);

  // Janela do KEYCON (tocar no K): idioma, tradutor e ditado por voz
  const openTranslate = canTranslate
    ? () => {
        setPopupOpen(false);
        setDictating(false);
        setTab('keyboard');
        setTranslating(true);
      }
    : undefined;
  const openDictate = VoiceTyping.canDictate
    ? () => {
        // Ditado: com as letras à vista, como no teclado normal
        setPopupOpen(false);
        setTranslating(false);
        setTab('keyboard');
        setDictating(true);
      }
    : Platform.OS === 'ios'
      ? () => {
          // A Apple não deixa teclados de outras empresas usarem o microfone: o iPhone
          // tem o ditado dele, no microfone embaixo do teclado
          setPopupOpen(false);
          showToast(t('No iPhone, toque no microfone embaixo do teclado para ditar.'), 3500);
        }
      : undefined;
  // Menu recolhido: a janela fecha junto
  useEffect(() => {
    if (menuHidden) setPopupOpen(false);
  }, [menuHidden]);

  // Setinha do menu: na linha do corretor (sugestões), à direita
  const menuToggleState = useMemo(
    () => (KeyboardBridge.canHideMenu ? { hidden: menuHidden, toggle: toggleMenu } : null),
    [menuHidden, toggleMenu],
  );

  // Trocar de teclado: na aba Mais (o menu tem só as seções)
  const moreActions: MoreAction[] = [
    ...(Platform.OS === 'android'
      ? [{ key: 'switch', icon: 'globo' as const, label: t('Trocar de teclado'), onPress: () => {
          setTab('keyboard');
          setConfirmSwitch(true);
        } }]
      : []),
  ];

  // Agenda e CRM abrem em tela grande: o menu desce, perto do polegar, e a área fica mais livre
  const menu = (
    <SystemMenuBar
      active={tab}
      onChange={handleTabChange}
      order={menuOrder}
      onReorder={reorderMenu}
      catalogLabel={segment.terms.catalog}
      menuHidden={menuHidden}
      fluid={menuMotion !== null}
      lite={lite}
      // O K: na área do teclado (letras) abre a janela do KEYCON; em qualquer outra área
      // (seções, tradução) volta para o teclado
      onLogoPress={() => {
        if (confirmSwitch) setConfirmSwitch(false);
        else if (tab === 'keyboard' && !translating) setPopupOpen(o => !o);
        else handleTabChange('keyboard');
      }}
      logoOpen={popupOpen}
    />
  );

  return (
    <KeyboardSizeContext.Provider value={keyboardSize}>
    <CompactKeyboardContext.Provider value={compact}>
    <MenuToggleContext.Provider value={menuToggleState}>
    <View
      style={styles.root}
      testID="corretor-keyboard"
      // Todo toque no teclado (outra caixa, uma tecla, um botão) fecha o popup "Colar";
      // não pega o toque para si, ele segue para quem foi tocado
      onStartShouldSetResponderCapture={() => {
        closeFieldPopup();
        return false;
      }}
      onLayout={e => {
        keyboardSize.current.height = e.nativeEvent.layout.height;
        // Celular deitado: menu numa linha só e teclas com a altura que sobra
        // Com o menu recolhido o teclado fica mais baixo: conta a altura do menu de volta,
        // senão o celular em pé passaria por deitado
        const menuBack = menuHiddenRef.current ? menuTopAdjust(false, false) - menuTopAdjust(true, false) : 0;
        // Só com a tela deitada: enquanto o menu expande, o teclado ainda está baixo e
        // passaria por deitado (o menu ia para o layout errado e não voltava)
        const screen = Dimensions.get('screen');
        const next = screen.width > screen.height && isCompactSize(e.nativeEvent.layout.width, e.nativeEvent.layout.height + menuBack);
        setCompact(c => (c === next ? c : next));
      }}>
      {/* Liquid Glass discreto: aurora suave atrás do menu, dos cards e das teclas */}
      {/* Celular fraco ou em economia de bateria: fundo liso (a aurora é desenho a mais) */}
      {!lite && <Aurora intensity={0.55} />}
      {/* Menu no topo, em todas as abas; a setinha antes do logotipo recolhe as abas */}
      {menu}

      {/* Área de conteúdo: teclado de letras ou área de vendas (desce com a gaveta) */}
      <Animated.View
        style={[
          // Travada: só a altura, SEM flex (no Android, com `flex: 1` no estilo o Yoga usa base
          // 0 e ignora a altura: as teclas sumiam). Solta: ocupa o que sobra (flex: 1).
          menuMotion === null ? styles.content : { height: menuMotion },
          { transform: [{ translateY: keyboardSize.offset }] },
        ]}
        onLayout={e => {
          contentHeight.current = e.nativeEvent.layout.height;
        }}>
        {mediaProgress && (
          <View style={[styles.progress, tab === 'keyboard' ? styles.progressOver : styles.progressAbove]} testID="media-progress">
            <View style={styles.progressTexts}>
              <Text numberOfLines={1} style={[styles.toastText, styles.progressText]}>
                {mediaProgress.phase === 'optimize'
                  ? t('Preparando o vídeo... {pct}%', { pct: mediaProgress.pct })
                  : t('Baixando... {pct}%', { pct: mediaProgress.pct })}
              </Text>
              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${mediaProgress.pct}%` }]} />
              </View>
            </View>
            <Pressable
              testID="media-progress-cancel"
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => {
                KeyboardBridge.cancelMedia().catch(() => {});
              }}
              style={({ pressed }) => pressed && { opacity: 0.6 }}>
              <Text style={[styles.toastText, styles.progressCancel]}>{t('Cancelar')}</Text>
            </Pressable>
          </View>
        )}
        {translating && <TranslatePanel onClose={() => setTranslating(false)} />}
        {confirmSwitch && (
          <SwitchConfirm
            onCancel={() => setConfirmSwitch(false)}
            onConfirm={() => {
              setConfirmSwitch(false);
              KeyboardBridge.switchKeyboard();
            }}
          />
        )}
        {!translating && tab === 'keyboard' && dictating && <DictationBar onClose={() => setDictating(false)} />}
        {!translating && tab === 'keyboard' && <TypingKeyboard key={`typing-${moreVisit}`} />}
        {/* Sem login no app, a área de vendas fica bloqueada (o ABC continua livre) */}
        {!translating && tab !== 'keyboard' && !loggedIn && <LoginRequiredPanel />}
        {!translating && tab !== 'keyboard' && loggedIn && plan.status === 'blocked' && <PlanLockedPanel feature="blocked" />}
        {!translating && salesOpen && tab === 'products' && (
          <ProductsTab
            folders={data.folders}
            segment={segment}
            onInsert={insert}
            onSendImage={sendImage}
            onShare={shareMedia}
            onShareWithCaption={shareWithCaption}
            onExpandedChange={setExpanded}
            onCollapse={collapseToKeyboard}
            onChanged={onDataChanged}
          />
        )}
        {!translating && salesOpen && tab === 'shortcuts' && (
          <ShortcutsTab shortcuts={data.shortcuts} seller={data.seller} onInsert={insert} onShare={shareMedia} onHeightChange={setHeightMode} onCollapse={collapseToKeyboard} onChanged={onDataChanged} />
        )}
        {!translating && salesOpen && tab === 'files' && (
          <FilesTab
            // Só o que a pessoa marcou para o teclado, na ordem que ela escolheu
            files={keyboardFiles}
            onSendImage={sendImage}
            onShare={shareMedia}
            onShareFiles={shareFiles}
            onInsert={insert}
            onExpandedChange={setExpanded}
            onCollapse={collapseToKeyboard}
            onChanged={onDataChanged}
          />
        )}
        {/* Plano grátis: sem Agenda e sem CRM */}
        {!translating && salesOpen && tab === 'agenda' && !plan.limits.agenda && <PlanLockedPanel feature="agenda" />}
        {!translating && salesOpen && tab === 'crm' && !plan.limits.crm && <PlanLockedPanel feature="crm" />}
        {!translating && salesOpen && tab === 'agenda' && plan.limits.agenda && (
          <KeyboardAgenda
            agenda={data.agenda}
            leads={data.crm}
            presetClient={scheduleFor}
            onNewClient={() => {
              setCrmForAgenda(true);
              setTab('crm');
            }}
            onInsert={sendAndClose}
            onChanged={onDataChanged}
            onClose={() => handleTabChange('keyboard')}
            onCollapse={collapseToKeyboard}
          />
        )}
        {!translating && salesOpen && tab === 'crm' && plan.limits.crm && (
          <KeyboardCRM
            segment={segment}
            leads={data.crm}
            agenda={data.agenda}
            onInsert={sendAndClose}
            onChanged={onDataChanged}
            onClose={() => handleTabChange('keyboard')}
            onSchedule={lead => {
              lastSalesTab.current = 'agenda';
              setTab('agenda');
              setScheduleFor(lead);
            }}
            newForAgenda={
              crmForAgenda
                ? lead => {
                    setCrmForAgenda(false);
                    lastSalesTab.current = 'agenda';
                    setTab('agenda');
                    setScheduleFor(lead);
                  }
                : undefined
            }
            onCollapse={collapseToKeyboard}
          />
        )}
        {!translating && salesOpen && tab === 'more' && (
          <MoreTab
            key={moreVisit}
            actions={moreActions}
            theme={data.theme}
            onThemeChange={onThemeChange}
            seller={data.seller}
            onProfileChange={saveProfile}
            onExpandedChange={setExpanded}
            onCollapse={collapseToKeyboard}
          />
        )}

        {pasteHint && (
          <View style={styles.pasteCard} testID="paste-hint">
            {!pasteHint.notice && <PasteArrow />}
            <View style={styles.pasteRow}>
              <View style={styles.pasteIcon}>
                <Icon name={pasteHint.notice ?? 'foto'} size={20} color={colors.primary} />
              </View>
              <View style={styles.pasteTexts}>
                <Text style={styles.pasteTitle}>{pasteHint.title}</Text>
                <Text style={styles.pasteBody}>{pasteHint.body}</Text>
              </View>
              <Pressable
                testID="paste-hint-ok"
                accessibilityRole="button"
                hitSlop={8}
                onPress={hidePasteHint}
                style={({ pressed }) => [styles.pasteOk, pressed && { opacity: 0.7 }]}>
                <Text style={styles.pasteOkText}>{t('Entendi')}</Text>
              </Pressable>
            </View>
            {!pasteHint.notice && (
              <Pressable
                testID="paste-hint-off"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: pasteHintOff }}
                hitSlop={6}
                onPress={togglePasteHintOff}
                style={styles.pasteOffRow}>
                <View style={[styles.pasteBox, pasteHintOff && styles.pasteBoxOn]}>
                  {pasteHintOff && <Icon name="check" size={13} color={colors.onPrimary} />}
                </View>
                <Text style={styles.pasteOffText}>{t('Não avisar novamente')}</Text>
              </Pressable>
            )}
            {pasteHint.action && canOpenInApp ? (
              <Pressable
                testID="paste-hint-share"
                accessibilityRole="button"
                hitSlop={6}
                onPress={() => {
                  const { request } = pasteHint.action!;
                  hidePasteHint();
                  openInApp(request)
                    .catch(() => false)
                    .then(ok => {
                      if (!ok) showToast(t('Não foi possível abrir o KEYCON. Abra o app e envie por lá.'), 3500);
                    });
                }}
                style={({ pressed }) => [styles.pasteShareRow, pressed && { opacity: 0.7 }]}>
                <Text style={styles.pasteShareText}>{pasteHint.action.label}</Text>
              </Pressable>
            ) : null}
          </View>
        )}
        {toast && (
          <Animated.View pointerEvents="none" style={[styles.toast, { opacity: toastOpacity }]}>
            <Text style={styles.toastText}>{toast}</Text>
          </Animated.View>
        )}
      </Animated.View>
      {/* Janela do KEYCON: por cima de tudo, logo abaixo do menu */}
      {popupOpen && (
        <KeyconPopup
          top={compact ? 44 : 58}
          onClose={() => setPopupOpen(false)}
          onTranslate={openTranslate}
          onDictate={openDictate}
        />
      )}
    </View>
    </MenuToggleContext.Provider>
    </CompactKeyboardContext.Provider>
    </KeyboardSizeContext.Provider>
  );
}

/**
 * iPhone: seta que sobe e desce apontando para o campo da mensagem (logo acima do
 * teclado). O teclado não pode colar imagem; só o "Colar" do próprio campo faz isso.
 */
function PasteArrow() {
  const styles = useStyles();
  const colors = useColors();
  const bounce = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bounce, { toValue: 1, duration: 450, useNativeDriver: true }),
        Animated.timing(bounce, { toValue: 0, duration: 450, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bounce]);
  const translateY = bounce.interpolate({ inputRange: [0, 1], outputRange: [0, -5] });
  return (
    <View style={styles.pasteArrowRow}>
      <Animated.View style={[styles.pasteArrow, { transform: [{ translateY }] }]}>
        <View style={{ transform: [{ rotate: '-90deg' }] }}>
          <Icon name="seta" size={16} color={colors.onPrimary} />
        </View>
      </Animated.View>
      <Text style={styles.pasteArrowText}>{t('Toque e segure no campo da mensagem')}</Text>
    </View>
  );
}

/** Pergunta antes de trocar para o teclado do sistema; o "voltar" do celular cancela. */
function SwitchConfirm({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: () => void }) {
  const styles = useStyles();
  useKeyboardBack(onCancel);
  return (
    <View style={styles.confirmSwitch} testID="switch-confirm">
      <ConfirmBox
        testID="switch-confirm-yes"
        message={t('Você quer trocar para o teclado padrão do sistema?')}
        confirmLabel={t('Trocar')}
        confirmIcon="globo"
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </View>
  );
}

function KeyboardRoot() {
  const { data, loggedIn, setTheme, reload } = useKeyboardData();
  return (
    // Paleta de vidro (Liquid Glass), como no app; as teclas continuam sólidas
    <ThemeProvider preference={data.theme} glass>
      <CorretorKeyboardContent data={data} loggedIn={loggedIn} onThemeChange={setTheme} onDataChanged={reload} />
    </ThemeProvider>
  );
}

// O ErrorBoundary fica por fora de tudo: um erro ao ler os dados ou o tema
// mostra a mensagem em vez de deixar o teclado em branco.
export default function CorretorKeyboard() {
  return (
    <KeyboardErrorBoundary>
      <KeyboardRoot />
    </KeyboardErrorBoundary>
  );
}

const useStyles = makeStyles(colors => ({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
    // A gaveta desce a área das abas: o que passa da borda não aparece
    overflow: 'hidden',
  },
  content: {
    flex: 1,
  },
  // Fundo sólido: as teclas não aparecem por trás da pergunta
  // Fundo sólido (canvas): no vidro, bg/surface são transparentes e o texto de baixo aparecia junto
  confirmSwitch: {
    position: 'absolute',
    top: 6,
    left: 8,
    right: 8,
    zIndex: 50,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  toast: {
    position: 'absolute',
    bottom: 12,
    alignSelf: 'center',
    maxWidth: '90%',
    backgroundColor: colors.toastBg,
    borderRadius: radius.sm,
    paddingHorizontal: 16,
    paddingVertical: 8,
    zIndex: 99,
  },
  progress: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: colors.toastBg,
    borderRadius: radius.sm,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  // Nas letras: em cima das sugestões, para dar para digitar enquanto o vídeo é preparado (à
  // direita fica livre a setinha do menu)
  progressOver: { position: 'absolute', top: 2, left: 8, right: 48, zIndex: 98 },
  // Nas outras abas: antes do conteúdo, sem cobrir nenhum botão
  progressAbove: { marginHorizontal: 8, marginTop: 2, marginBottom: 4 },
  progressTexts: { flex: 1, gap: 5 },
  progressText: { textAlign: 'left' },
  progressTrack: { height: 3, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.2)' },
  progressFill: { height: 3, borderRadius: 2, backgroundColor: colors.primary },
  progressCancel: { fontWeight: '700' },
  // No topo do teclado: perto do campo da mensagem, para onde a seta aponta
  pasteCard: {
    position: 'absolute',
    top: 6,
    left: 8,
    right: 8,
    zIndex: 98,
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.canvas,
    borderWidth: 1.5,
    borderColor: colors.primary,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
  },
  pasteArrowRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pasteArrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  pasteArrowText: { color: colors.primary, fontSize: 13, fontWeight: '700' },
  pasteRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pasteOffRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', marginLeft: 46 },
  pasteBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pasteBoxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  pasteOffText: { color: colors.textMuted, fontSize: 12.5 },
  pasteShareRow: { alignSelf: 'flex-start', marginLeft: 46, paddingVertical: 2 },
  pasteShareText: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  pasteIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primarySoft,
  },
  pasteTexts: { flex: 1, gap: 2 },
  pasteTitle: { color: colors.text, fontSize: 14, fontWeight: '700' },
  pasteBody: { color: colors.textMuted, fontSize: 12.5, lineHeight: 17 },
  pasteOk: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  pasteOkText: { color: colors.onPrimary, fontSize: 13, fontWeight: '700' },
  toastText: {
    color: colors.toastText,
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  errorContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  errorSubtitle: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
    marginBottom: 12,
  },
  errorButton: {
    color: colors.primaryText,
    fontSize: 15,
    fontWeight: '600',
    padding: 12,
  },
}));
