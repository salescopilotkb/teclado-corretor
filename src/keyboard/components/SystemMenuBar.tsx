import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, useWindowDimensions, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { t } from '../../i18n';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { MainSystemTab, MenuTab } from '../../types';
import { KEYBOARD_SIDE_PAD, makeStyles, useColors } from '../theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { KeyconMark } from './KeyconLogo';
import { MENU_ICON_DARK, MENU_ICON_LIGHT, MenuCard } from './MenuCard';
import { MENU_ANIMATION_MS, MENU_EASING, MENU_FADE_MS } from './MenuToggle';
import { useCompactKeyboard } from '../hooks/useCompactKeyboard';

/** Ícone e nome de cada aba (também usados na prévia do app, em Configurações do teclado). */
export const MENU_BUTTONS: Record<MenuTab, { label: string; icon: IconName }> = {
  // Locker é marca: o mesmo nome nos 3 idiomas (t() não tem tradução para ele)
  files: { label: 'Locker', icon: 'foto' },
  products: { label: 'Produtos', icon: 'caixa' },
  shortcuts: { label: 'Atalhos', icon: 'atalhos' },
  agenda: { label: 'Agenda', icon: 'calendario' },
  crm: { label: 'CRM', icon: 'clientes' },
  more: { label: 'Mais', icon: 'mais' },
};

/** Segurar este tempo num botão: o teclado vibra e o botão descola para ser arrastado. */
const DRAG_HOLD_MS = 1000;
/** Mexeu o dedo mais que isso antes de segurar: não é toque nem arrasto. */
const TAP_SLOP = 12;

/** Altura do cartão do menu (o K e as seis abas, com o nome embaixo do ícone). */
export const MENU_CARD_HEIGHT = 58;
export const MENU_CARD_RADIUS = 24;
/** Canto do K e das abas: acompanha a curva do cartão, que passa 5 pontos por fora. */
export const MENU_ITEM_RADIUS = MENU_CARD_RADIUS - 5;
/** Largura do K, antes da linha que o separa das abas. */
export const MENU_LOGO_WIDTH = 56;
/** Respiro entre a borda de cima do teclado e o cartão, e embaixo dele. */
export const MENU_PAD_Y = 3;
/** Folga dos lados do cartão: a mesma das teclas. */
export const MENU_PAD_X = KEYBOARD_SIDE_PAD;
/** Altura do menu em pé: o cartão e o respiro. */
export const MENU_HEIGHT = MENU_CARD_HEIGHT + MENU_PAD_Y * 2;
/**
 * Tamanho do nome das abas para a largura do cartão: o mesmo em todas, menor nas telas
 * estreitas, para "Shortcuts" (o mais comprido) caber sem reticências.
 */
export function menuLabelSize(width: number): number {
  const tab = (width - MENU_PAD_X * 2 - MENU_LOGO_WIDTH - 10) / 6 - 2;
  return Math.max(9, Math.min(11.5, Math.floor((tab / 4.65) * 2) / 2));
}
/** Menu recolhido: some (a setinha para abrir fica na linha do corretor). */
const MENU_HEIGHT_HIDDEN = 0;
/** Celular deitado: tudo numa linha baixa. */
const MENU_HEIGHT_COMPACT = 40;
const CARD_HEIGHT_COMPACT = 34;
/**
 * Altura do menu antigo (linha do logotipo 34 + abas 48 + borda 1): a altura do teclado
 * no Android e no iPhone foi calculada com ela. O menu novo é mais baixo, então o teclado
 * encolhe a diferença (as letras continuam do mesmo tamanho).
 */
const BASE_MENU_HEIGHT = 83;
/**
 * iPhone: pontos a menos para o teclado recolhido ter a altura do teclado da Apple (medida no
 * WhatsApp): 4 na linha das sugestões (SuggestionBar) e 2 em cada fileira de teclas.
 */
const IPHONE_TRIM = Platform.OS === 'ios' && !Platform.isPad ? 12 : 0;

/** Ajuste da altura do teclado (KeyboardBridge.setTopAdjust) para o menu atual. */
export function menuTopAdjust(hidden: boolean, compact: boolean): number {
  if (compact) return 0;
  return (hidden ? MENU_HEIGHT_HIDDEN : MENU_HEIGHT) - BASE_MENU_HEIGHT - IPHONE_TRIM;
}

interface Props {
  active: MainSystemTab;
  onChange: (tab: MainSystemTab) => void;
  /** Ordem dos botões escolhida pelo usuário. */
  order: MenuTab[];
  /** Soltou um botão arrastado: a nova ordem (para salvar). */
  onReorder: (order: MenuTab[]) => void;
  /** Nome do catálogo no ramo do usuário ("Imóveis", "Cardápio"...). */
  catalogLabel?: string;
  /** Abas recolhidas pela setinha: fica só o K, o idioma e a setinha. */
  menuHidden?: boolean;
  /**
   * O menu está recolhendo/expandindo: a área ocupa o espaço que sobra acima das teclas
   * (que ficam travadas), acompanhando a altura do teclado sem animar nada no JS.
   */
  fluid?: boolean;
  /** Tocar no K: abre a janela do KEYCON (idioma, tradutor, ditado). Sem ela, volta às letras. */
  onLogoPress?: () => void;
  /** A janela do KEYCON está aberta. */
  logoOpen?: boolean;
}

/**
 * Menu do teclado, SEMPRE VISÍVEL no topo, num cartão só: o K do KEYCON, uma linha fina e as
 * seções (Locker, Produtos, Atalhos, Agenda, CRM, Mais), ícone coral com o nome embaixo.
 * A aberta tem o fundo com um toque de coral. Tocar de novo nela volta para as letras.
 * Celular deitado: o nome vai para o lado do ícone.
 * A setinha coral que recolhe e mostra o menu fica na linha do corretor, à direita.
 * Tocar no K abre a janela do KEYCON: idioma de digitação, tradutor e ditado por voz.
 * "Trocar de teclado" fica na aba Mais.
 *
 * Segurar um botão por 1 segundo: o teclado vibra, o botão descola do fundo
 * e acompanha o dedo; soltar em outra posição muda a ordem (fica salva).
 */
export const SystemMenuBar = memo(({ active, onChange, order, onReorder, catalogLabel, menuHidden = false, fluid = false, onLogoPress, logoOpen }: Props) => {
  const styles = useStyles();
  const dark = useColors().scheme === 'dark';
  const compact = useCompactKeyboard();
  const labelSize = menuLabelSize(useWindowDimensions().width);
  // Recolher/mostrar: a linha NÃO muda de tamanho, só desliza e esmaece (animação nativa,
  // fora do JS). A altura da área não é animada aqui: enquanto o menu anda (`fluid`), ela
  // ocupa o que sobra entre o teclado (que muda de altura no nativo) e as teclas (travadas)
  const showAnim = useRef(new Animated.Value(menuHidden ? 0 : 1)).current;
  const [tabsMounted, setTabsMounted] = useState(!menuHidden);
  const firstTabsRun = useRef(true);
  useEffect(() => {
    if (firstTabsRun.current) {
      firstTabsRun.current = false;
      return;
    }
    setTabsMounted(true);
    const to = menuHidden ? 0 : 1;
    // Recolhendo, o teclado só encolhe depois que o menu sumiu: esmaece mais rápido
    const duration = menuHidden ? MENU_FADE_MS : MENU_ANIMATION_MS;
    Animated.timing(showAnim, { toValue: to, duration, easing: MENU_EASING, useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
      if (finished && menuHidden) setTabsMounted(false);
    });
  }, [menuHidden, showAnim]);

  // Ordem na tela: acompanha o dedo enquanto arrasta; salva ao soltar
  const [items, setItems] = useState<MenuTab[]>(order);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => setItems(order), [order]);

  const [dragging, setDragging] = useState<MenuTab | null>(null);
  const draggingRef = useRef<MenuTab | null>(null);
  /** Quanto o botão arrastado está fora do lugar dele (acompanha o dedo). */
  const [dragX, setDragX] = useState(0);
  /** Botão sob o dedo (para o efeito de toque). */
  const [pressedKey, setPressedKey] = useState<MenuTab | null>(null);
  const gesture = useRef<{ key: MenuTab; x0: number; lastX: number; moved: boolean; timer: ReturnType<typeof setTimeout> | null } | null>(
    null,
  );
  const barRef = useRef<View>(null);
  const bar = useRef({ x: 0, width: 0 });

  const measureBar = useCallback((e?: LayoutChangeEvent) => {
    if (e) bar.current.width = e.nativeEvent.layout.width;
    if (Platform.OS === 'web') {
      // Na web a página pode reduzir o teclado (zoom do simulador): mede na tela,
      // na mesma escala dos toques (posição e largura; a conta é proporcional)
      barRef.current?.measureInWindow((x, _y, width) => {
        const sx = (globalThis as { scrollX?: number }).scrollX ?? 0;
        if (width > 0) bar.current = { x: x + sx, width };
      });
      return;
    }
    barRef.current?.measure((_x, _y, width, _h, pageX) => {
      if (typeof pageX === 'number') bar.current = { x: pageX, width: width || bar.current.width };
    });
  }, []);

  /** Botão na posição x da tela. */
  const keyAt = (pageX: number): MenuTab | null => {
    const { x, width } = bar.current;
    const list = itemsRef.current;
    if (!width || !list.length) return null;
    return list[Math.max(0, Math.min(list.length - 1, Math.floor(((pageX - x) / width) * list.length)))];
  };

  /** Centro do lugar `index` na tela (os botões dividem a barra igualmente). */
  const slotCenter = (index: number) => {
    const { x, width } = bar.current;
    const slot = width / itemsRef.current.length;
    return x + slot * (index + 0.5);
  };

  const endGesture = () => {
    const g = gesture.current;
    if (g?.timer) clearTimeout(g.timer);
    gesture.current = null;
    setPressedKey(null);
    if (draggingRef.current) {
      draggingRef.current = null;
      setDragging(null);
      setDragX(0);
      const next = itemsRef.current;
      if (next.join() !== order.join()) onReorder(next);
    }
  };

  // A barra recebe o gesto inteiro (como o teclado de letras): um toque abre a
  // seção; segurar e arrastar muda a ordem. Funciona com o dedo e com o mouse.
  const responder = {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => !draggingRef.current,
    onResponderGrant: (e: GestureResponderEvent) => {
      measureBar();
      const pageX = e.nativeEvent.pageX;
      const key = keyAt(pageX);
      if (!key) return;
      setPressedKey(key);
      const g = { key, x0: pageX, lastX: pageX, moved: false, timer: null as ReturnType<typeof setTimeout> | null };
      g.timer = setTimeout(() => {
        g.timer = null;
        if (g.moved) return;
        // Segurou 1 s: vibra e o botão descola, já embaixo do dedo
        KeyboardBridge.hapticLongPress();
        draggingRef.current = key;
        setDragging(key);
        setPressedKey(null);
        setDragX(g.lastX - slotCenter(itemsRef.current.indexOf(key)));
      }, DRAG_HOLD_MS);
      gesture.current = g;
    },
    onResponderMove: (e: GestureResponderEvent) => {
      const g = gesture.current;
      if (!g) return;
      const pageX = e.nativeEvent.pageX;
      g.lastX = pageX;
      const key = draggingRef.current;
      if (!key) {
        // Mexeu antes de segurar: desiste (nem toque nem arrasto)
        if (Math.abs(pageX - g.x0) > TAP_SLOP) {
          g.moved = true;
          setPressedKey(null);
        }
        return;
      }
      // O botão arrastado vai para a posição sob o dedo; os outros abrem espaço
      const target = keyAt(pageX);
      const list = itemsRef.current;
      if (target && target !== key) {
        const next = list.filter(k => k !== key);
        next.splice(list.indexOf(target), 0, key);
        itemsRef.current = next;
        setItems(next);
      }
      // ...e continua grudado no dedo (deslocado do centro do lugar novo)
      setDragX(pageX - slotCenter(itemsRef.current.indexOf(key)));
    },
    onResponderRelease: () => {
      const g = gesture.current;
      const tapped = g && !g.moved && !draggingRef.current && g.timer ? g.key : null;
      endGesture();
      // Tocar de novo na aba aberta volta para as letras
      if (tapped) onChange(tapped === active ? 'keyboard' : tapped);
    },
    onResponderTerminate: endGesture,
  };

  const tabs = (
    <View ref={barRef} style={styles.tabs} onLayout={measureBar} {...responder}>
      {items.map(key => {
        const btn = MENU_BUTTONS[key];
        const selected = key === active;
        const lifted = key === dragging;
        const label = key === 'products' && catalogLabel ? catalogLabel : t(btn.label);
        return (
          <View
            key={key}
            testID={`system-btn-${key}`}
            accessible
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityHint={t('Segure e arraste para mudar a ordem')}
            accessibilityState={{ selected }}
            // Leitor de tela: tocar duas vezes abre a seção
            accessibilityActions={[{ name: 'activate' }]}
            onAccessibilityAction={() => onChange(key)}
            style={[
              styles.tab,
              compact && styles.tabCompact,
              selected && styles.tabActive,
              lifted && styles.tabLifted,
              lifted && { transform: [{ translateX: dragX }, { translateY: -4 }, { scale: 1.12 }] },
              pressedKey === key && !dragging && styles.pressed,
              !!dragging && !lifted && styles.tabWaiting,
            ]}>
            <Icon name={btn.icon} size={compact ? 18 : 25} color={styles.icon.color} strokeWidth={1.6} />
            <Text style={[styles.label, { fontSize: labelSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} allowFontScaling={false}>
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );

  // Parado: a altura certa. Andando: o que sobra acima das teclas (no máximo a do menu)
  const height = compact
    ? { height: MENU_HEIGHT_COMPACT }
    : fluid
      ? { flex: 1, minHeight: 0, maxHeight: MENU_HEIGHT }
      : { height: menuHidden ? MENU_HEIGHT_HIDDEN : MENU_HEIGHT };
  const cardHeight = compact ? CARD_HEIGHT_COMPACT : MENU_CARD_HEIGHT;
  const padY = compact ? (MENU_HEIGHT_COMPACT - CARD_HEIGHT_COMPACT) / 2 : MENU_PAD_Y;
  // Menu recolhido (em pé): some de vez; a setinha para abrir fica na linha do corretor
  const gone = !compact && !tabsMounted;
  // Recolhendo: a linha sobe um pouco e esmaece (sem mudar de tamanho)
  const slide = compact
    ? null
    : {
        opacity: showAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.35, 1] }),
        transform: [
          { translateY: showAnim.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) },
        ],
      };

  return (
    <Animated.View style={[styles.wrap, height]} testID="system-menu-bar">
      {
        // Altura fixa (a de aberto): recolher não aperta nada, só esconde. A linha fica
        // SEMPRE montada (recolhida, a área tem altura 0 e corta): no Android, desmontar e
        // montar de novo uma View presa a uma animação nativa a deixava parada no meio
        // (fora de lugar e do tamanho errado) ao expandir
        <Animated.View
          pointerEvents={gone ? 'none' : 'auto'}
          importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={gone}
          style={[styles.stage, { height: compact ? MENU_HEIGHT_COMPACT : MENU_HEIGHT }, slide]}>
          <View style={[styles.card, { height: cardHeight, marginTop: padY }]}>
            <MenuCard dark={dark} radius={compact ? CARD_HEIGHT_COMPACT / 2 : MENU_CARD_RADIUS} />
            {/* O K do KEYCON: abre a janela com o idioma, o tradutor e o ditado */}
            <Pressable
              testID="system-btn-keyboard"
              accessibilityRole="button"
              accessibilityLabel={t('KEYCON: idioma, tradutor e ditado')}
              accessibilityState={{ expanded: !!logoOpen }}
              hitSlop={{ top: 6, left: 6 }}
              onPress={() => (onLogoPress ? onLogoPress() : onChange('keyboard'))}
              style={({ pressed }) => [styles.logo, logoOpen && styles.tabActive, pressed && styles.pressed]}>
              <KeyconMark size={compact ? 18 : 25} />
            </Pressable>
            <View style={[styles.divider, compact && styles.dividerCompact]} />
            {tabs}
          </View>
        </Animated.View>
      }
    </Animated.View>
  );
});

const useStyles = makeStyles(colors => {
  const dark = colors.scheme === 'dark';
  return {
    wrap: {
      // Recolhendo, o que passa não aparece
      overflow: 'hidden',
    },
    stage: { paddingHorizontal: MENU_PAD_X },
    card: { flexDirection: 'row', alignItems: 'center', paddingRight: 5 },
    logo: {
      width: MENU_LOGO_WIDTH - 8,
      marginLeft: 5,
      marginRight: 3,
      alignSelf: 'stretch',
      marginVertical: 5,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: MENU_ITEM_RADIUS,
    },
    divider: { width: 1, height: 27, marginRight: 4, backgroundColor: dark ? 'rgba(255, 220, 210, 0.3)' : 'rgba(27, 30, 38, 0.16)' },
    dividerCompact: { height: 18 },
    /** As seis abas dividem o resto do cartão igualmente (a conta do arrasto depende disso). */
    tabs: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', paddingVertical: 4 },
    tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 1, borderRadius: MENU_ITEM_RADIUS },
    tabCompact: { flexDirection: 'row', gap: 6 },
    label: { color: colors.text, fontSize: 11.5, lineHeight: 14, fontWeight: '500' },
    /** Aba aberta: um toque de coral por trás. */
    tabActive: { backgroundColor: dark ? 'rgba(241, 120, 96, 0.24)' : 'rgba(241, 120, 96, 0.18)' },
    /** Botão "descolado": mais alto, com sombra, por cima dos outros e seguindo o dedo. */
    tabLifted: {
      zIndex: 10,
      backgroundColor: dark ? '#4A3A38' : '#FFE3DB',
      shadowColor: '#000',
      shadowOpacity: 0.35,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    /** Os outros botões ficam mais apagados enquanto um é arrastado. */
    tabWaiting: { opacity: 0.6 },
    pressed: { opacity: 0.7 },
    icon: { color: dark ? MENU_ICON_DARK : MENU_ICON_LIGHT },
  };
});
