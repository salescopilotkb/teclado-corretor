import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { t } from '../../i18n';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { MainSystemTab, MenuTab } from '../../types';
import { brand, makeStyles, useColors } from '../theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { KeyconLogo, KeyconMark } from './KeyconLogo';
import { GlowBorder } from './GlowBorder';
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

/** Altura da pílula (o K e as abas, dentro da borda iluminada). */
const PILL_HEIGHT = 50;
/** Folga em volta da pílula: o brilho da borda passa dela e ilumina em volta. */
const PAD_X = 10;
const PAD_Y = 8;
/** Altura do menu em pé: a pílula e a folga do brilho. */
const MENU_HEIGHT = PILL_HEIGHT + PAD_Y * 2;
/** Menu recolhido: some (a setinha para abrir fica na linha do corretor). */
const MENU_HEIGHT_HIDDEN = 0;
/** Celular deitado: tudo numa linha baixa. */
const MENU_HEIGHT_COMPACT = 40;
const PILL_HEIGHT_COMPACT = 32;
/**
 * Altura do menu antigo (linha do logotipo 34 + abas 48 + borda 1): a altura do teclado
 * no Android e no iPhone foi calculada com ela. O menu novo é mais baixo, então o teclado
 * encolhe a diferença (as letras continuam do mesmo tamanho).
 */
const BASE_MENU_HEIGHT = 83;

/** Ajuste da altura do teclado (KeyboardBridge.setTopAdjust) para o menu atual. */
export function menuTopAdjust(hidden: boolean, compact: boolean): number {
  if (compact) return 0;
  return (hidden ? MENU_HEIGHT_HIDDEN : MENU_HEIGHT) - BASE_MENU_HEIGHT;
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
  /** Celular fraco ou economia de bateria: o brilho da borda fica parado. */
  lite?: boolean;
}

/**
 * Menu do teclado, SEMPRE VISÍVEL no topo, numa linha só:
 *  - uma pílula escura com o K do KEYCON (tocar volta para as letras) e os botões das
 *    seções (Locker, Produtos, Atalhos, Agenda, CRM, Mais), com ícone e nome; o aberto
 *    fica coral, com um tracinho coral embaixo. Tocar de novo nele volta para as letras;
 * A setinha coral que recolhe e mostra o menu fica na linha do corretor, à direita.
 * Tocar no K abre a janela do KEYCON: idioma de digitação, tradutor e ditado por voz.
 * "Trocar de teclado" fica na aba Mais.
 *
 * Segurar um botão por 1 segundo: o teclado vibra, o botão descola do fundo
 * e acompanha o dedo; soltar em outra posição muda a ordem (fica salva).
 */
export const SystemMenuBar = memo(({ active, onChange, order, onReorder, catalogLabel, menuHidden = false, fluid = false, onLogoPress, logoOpen, lite = false }: Props) => {
  const colors = useColors();
  const styles = useStyles();
  const compact = useCompactKeyboard();
  // Recolher/mostrar: a pílula NÃO muda de tamanho, só desliza e esmaece (animação nativa,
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
    // No iPhone o teclado só encolhe depois que o menu sumiu: esmaece mais rápido
    const duration = menuHidden && Platform.OS !== 'android' ? MENU_FADE_MS : MENU_ANIMATION_MS;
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
        const lit = selected || lifted;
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
            <Icon name={btn.icon} size={compact ? 17 : 19} color={lit ? '#FFFFFF' : colors.text} strokeWidth={1.8} />
            <Text
              style={[styles.label, compact && styles.labelCompact, lit && styles.labelActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}>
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
  const pillHeight = compact ? PILL_HEIGHT_COMPACT : PILL_HEIGHT;
  const padY = compact ? (MENU_HEIGHT_COMPACT - PILL_HEIGHT_COMPACT) / 2 : PAD_Y;
  // Largo (tablet, celular deitado): o K com o nome KEYCON, como no layout
  const [wide, setWide] = useState(false);
  const [width, setWidth] = useState(0);
  // Menu recolhido (em pé): some de vez; a setinha para abrir fica na linha do corretor
  const gone = !compact && !tabsMounted;
  // Recolhendo: a pílula sobe um pouco e esmaece (sem mudar de tamanho)
  const slide = compact
    ? null
    : {
        opacity: showAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.35, 1] }),
        transform: [
          { translateY: showAnim.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) },
        ],
      };

  return (
    <Animated.View
      style={[styles.wrap, height]}
      testID="system-menu-bar"
      onLayout={e => {
        const w = e.nativeEvent.layout.width;
        const next = w >= 520;
        setWide(v => (v === next ? v : next));
        setWidth(v => (v === w ? v : w));
      }}>
      {
        // Altura fixa (a de aberto): recolher não aperta nada, só esconde. A pílula fica
        // SEMPRE montada (recolhida, a área tem altura 0 e corta): no Android, desmontar e
        // montar de novo uma View presa a uma animação nativa a deixava parada no meio
        // (fora de lugar e do tamanho errado) ao expandir
        <Animated.View
          pointerEvents={gone ? 'none' : 'auto'}
          importantForAccessibility={gone ? 'no-hide-descendants' : 'auto'}
          accessibilityElementsHidden={gone}
          style={[styles.stage, { height: compact ? MENU_HEIGHT_COMPACT : MENU_HEIGHT }, slide]}>
          {/* A borda (sem fundo): o filete com o laranja fixo perto do K, em degradê até o cinza */}
          <GlowBorder
            width={width}
            height={compact ? MENU_HEIGHT_COMPACT : MENU_HEIGHT}
            insetX={PAD_X}
            insetY={padY}
            pillHeight={pillHeight}
            still={lite || gone}
          />
          <View style={[styles.pill, { height: pillHeight, marginTop: padY, borderRadius: pillHeight / 2 }]}>
            {/* O K do KEYCON: abre a janela com o idioma, o tradutor e o ditado */}
            <Pressable
              testID="system-btn-keyboard"
              accessibilityRole="button"
              accessibilityLabel={t('KEYCON: idioma, tradutor e ditado')}
              accessibilityState={{ expanded: !!logoOpen }}
              hitSlop={6}
              onPress={() => (onLogoPress ? onLogoPress() : onChange('keyboard'))}
              style={({ pressed }) => [styles.logo, pressed && styles.pressed]}>
              {wide ? <KeyconLogo size={compact ? 15 : 18} /> : <KeyconMark size={compact ? 16 : 20} />}
            </Pressable>
            <View style={styles.pillDivider} />
            {dragging ? (
              <View style={styles.flex}>
                <Text style={styles.dragHint} numberOfLines={1}>
                  {t('Arraste para mudar a ordem')}
                </Text>
                {tabs}
              </View>
            ) : (
              tabs
            )}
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
      // O brilho da borda fica dentro da folga; recolhendo, o que passa não aparece
      overflow: 'hidden',
    },
    stage: { paddingHorizontal: PAD_X },
    flex: { flex: 1 },
    /** A pílula: sem fundo, só o conteúdo (a borda é o GlowBorder). */
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 14,
      paddingRight: 6,
    },
    logo: { height: '100%', justifyContent: 'center', paddingRight: 2 },
    pillDivider: { width: 1, height: 22, marginHorizontal: 6, backgroundColor: dark ? 'rgba(255, 255, 255, 0.18)' : colors.divider },
    dragHint: {
      position: 'absolute',
      top: -2,
      left: 0,
      right: 0,
      textAlign: 'center',
      fontSize: 9,
      fontWeight: '600',
      color: colors.primaryText,
    },
    tabs: { flex: 1, flexDirection: 'row', alignSelf: 'stretch', paddingVertical: 5, gap: 2 },
    tab: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: 1,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: 'transparent',
    },
    /** Celular deitado: abas com o ícone ao lado do nome. */
    tabCompact: { flexDirection: 'row', gap: 5 },
    /** Aba aberta: coral, com brilho. */
    tabActive: {
      backgroundColor: 'rgba(233, 104, 78, 0.78)',
      borderColor: 'rgba(255, 168, 146, 0.95)',
      shadowColor: brand.coral,
      shadowOpacity: 0.6,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 0 },
    },
    /** Botão "descolado": mais alto, com sombra, por cima dos outros e seguindo o dedo. */
    tabLifted: {
      zIndex: 10,
      backgroundColor: colors.surface,
      borderColor: colors.primary,
      shadowColor: '#000',
      shadowOpacity: 0.35,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    /** Os outros botões ficam mais apagados enquanto um é arrastado. */
    tabWaiting: { opacity: 0.6 },
    pressed: { opacity: 0.7 },
    label: { color: colors.text, fontSize: 10, fontWeight: '500' },
    labelCompact: { fontSize: 12 },
    labelActive: { color: '#FFFFFF', fontWeight: '600' },
  };
});
