import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { LANGUAGES, getTypingLanguage, nextTypingLanguage, onTypingLanguageChange, t } from '../../i18n';
import type { Lang } from '../../i18n';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { MainSystemTab, MenuTab } from '../../types';
import { brand, makeStyles, useColors } from '../theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { KeyconLogo, KeyconMark } from './KeyconLogo';
import { MENU_ANIMATION_MS, MENU_EASING, MenuToggle } from './MenuToggle';
import { useCompactKeyboard } from '../hooks/useCompactKeyboard';
import { chooseTypingLanguage } from '../keyboardSettings';

const BUTTONS: Record<MenuTab, { label: string; icon: IconName }> = {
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

/** Altura do menu em pé: a pílula (logotipo + abas) e o espaço do tracinho embaixo. */
const MENU_HEIGHT = 56;
/** Altura do menu em pé com as abas recolhidas (só o K, o idioma e a setinha). */
const MENU_HEIGHT_HIDDEN = 42;
/** Altura da pílula com as abas à vista e recolhidas. */
const PILL_HEIGHT = 44;
const PILL_HEIGHT_HIDDEN = 36;
/** Celular deitado: tudo numa linha baixa. */
const MENU_HEIGHT_COMPACT = 40;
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
  /** Setinha coral na ponta direita (sem ela, as abas ficam sempre à vista). */
  onToggleMenu?: () => void;
}

/**
 * Menu do teclado, SEMPRE VISÍVEL no topo, numa linha só:
 *  - uma pílula escura com o K do KEYCON (tocar volta para as letras) e os botões das
 *    seções (Locker, Produtos, Atalhos, Agenda, CRM, Mais), com ícone e nome; o aberto
 *    fica coral, com um tracinho coral embaixo. Tocar de novo nele volta para as letras;
 *  - à direita, o idioma de digitação (🌐 PT ⌄: tocar troca o corretor e as sugestões)
 *    e a setinha coral, que recolhe as abas.
 * Traduzir, ditado por voz e "trocar de teclado" ficam na aba Mais.
 *
 * Segurar um botão por 1 segundo: o teclado vibra, o botão descola do fundo
 * e acompanha o dedo; soltar em outra posição muda a ordem (fica salva).
 */
export const SystemMenuBar = memo(({ active, onChange, order, onReorder, catalogLabel, menuHidden = false, onToggleMenu }: Props) => {
  const colors = useColors();
  const styles = useStyles();
  const compact = useCompactKeyboard();
  // Recolher/expandir as abas: a altura do menu desliza junto com a do teclado
  const tabsAnim = useRef(new Animated.Value(menuHidden ? 0 : 1)).current;
  const [tabsMounted, setTabsMounted] = useState(!menuHidden);
  const firstTabsRun = useRef(true);
  useEffect(() => {
    if (firstTabsRun.current) {
      firstTabsRun.current = false;
      return;
    }
    setTabsMounted(true);
    Animated.timing(tabsAnim, {
      toValue: menuHidden ? 0 : 1,
      duration: MENU_ANIMATION_MS,
      easing: MENU_EASING,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (finished && menuHidden) setTabsMounted(false);
    });
  }, [menuHidden, tabsAnim]);
  const toggle = onToggleMenu ? <MenuToggle hidden={menuHidden} onPress={onToggleMenu} /> : null;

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
        const btn = BUTTONS[key];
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
            {/* Tracinho coral embaixo da pílula, sob a aba aberta */}
            {selected && !compact && !dragging && <View pointerEvents="none" style={styles.indicator} />}
          </View>
        );
      })}
    </View>
  );

  const height = compact
    ? MENU_HEIGHT_COMPACT
    : tabsAnim.interpolate({ inputRange: [0, 1], outputRange: [MENU_HEIGHT_HIDDEN, MENU_HEIGHT] });
  const pillHeight = compact
    ? MENU_HEIGHT_COMPACT - 6
    : tabsAnim.interpolate({ inputRange: [0, 1], outputRange: [PILL_HEIGHT_HIDDEN, PILL_HEIGHT] });
  const showTabs = tabsMounted || compact;
  // Largo (tablet, celular deitado): o K com o nome KEYCON, como no layout
  const [wide, setWide] = useState(false);

  return (
    <Animated.View
      style={[styles.wrap, { height }]}
      testID="system-menu-bar"
      onLayout={e => {
        const next = e.nativeEvent.layout.width >= 520;
        setWide(w => (w === next ? w : next));
      }}>
      {/* Uma pílula só: o vidro com o K e as abas, e na ponta o idioma e a setinha */}
      <Animated.View style={[styles.outer, { height: pillHeight }]}>
        <View style={[styles.pill, showTabs ? styles.pillOpen : null]}>
          {/* O K do KEYCON: tocar volta para as letras */}
          <Pressable
            testID="system-btn-keyboard"
            accessibilityRole="tab"
            accessibilityLabel={t('Teclado')}
            accessibilityState={{ selected: active === 'keyboard' }}
            hitSlop={6}
            onPress={() => onChange('keyboard')}
            style={({ pressed }) => [styles.logo, pressed && styles.pressed]}>
            {wide ? <KeyconLogo size={compact ? 15 : 18} /> : <KeyconMark size={compact ? 16 : 19} />}
          </Pressable>
          {showTabs && (
            <Animated.View style={[styles.tabsWrap, !compact && { opacity: tabsAnim }]}>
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
            </Animated.View>
          )}
        </View>
        {!showTabs && <View style={styles.flex} />}
        <View style={styles.side}>
          {/* Idioma de digitação: tocar troca (o do app, o de venda e o outro) */}
          <LanguageButton />
          {toggle && <View style={styles.divider} />}
          {toggle}
        </View>
      </Animated.View>
    </Animated.View>
  );
});

/** "🌐 PT ⌄": o idioma em que o teclado corrige e sugere; tocar passa para o próximo. */
function LanguageButton() {
  const colors = useColors();
  const styles = useStyles();
  const [lang, setLang] = useState<Lang>(getTypingLanguage);
  useEffect(() => onTypingLanguageChange(setLang), []);
  const name = LANGUAGES.find(l => l.id === lang)?.label ?? lang;
  return (
    <Pressable
      testID="system-btn-language"
      accessibilityRole="button"
      accessibilityLabel={t('Idioma de digitação: {lang}. Toque para trocar.', { lang: name })}
      hitSlop={6}
      onPress={() => chooseTypingLanguage(nextTypingLanguage())}
      style={({ pressed }) => [styles.langChip, pressed && styles.pressed]}>
      <Icon name="globo" size={15} color={colors.text} strokeWidth={1.7} />
      <Text style={styles.langText}>{lang.toUpperCase()}</Text>
      <Icon name="chevronBaixo" size={12} color={colors.text} strokeWidth={2.2} />
    </Pressable>
  );
}

const useStyles = makeStyles(colors => {
  const dark = colors.scheme === 'dark';
  return {
    wrap: {
      paddingHorizontal: 6,
      paddingTop: 3,
      backgroundColor: colors.bg,
    },
    flex: { flex: 1 },
    /** A pílula de fora: o menu inteiro, com o brilho coral na borda. */
    outer: {
      flexDirection: 'row',
      alignItems: 'stretch',
      paddingRight: 4,
      borderRadius: 24,
      backgroundColor: dark ? 'rgba(20, 22, 28, 0.96)' : colors.surface,
      borderWidth: 1,
      borderColor: 'rgba(241, 120, 96, 0.55)',
      borderTopColor: 'rgba(255, 170, 150, 0.7)',
      shadowColor: brand.coral,
      shadowOpacity: dark ? 0.45 : 0.25,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 0 },
      elevation: 4,
    },
    /** O vidro de dentro: o K e as abas. */
    pill: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingLeft: 10,
      paddingRight: 2,
      margin: -1,
      borderRadius: 24,
      backgroundColor: dark ? 'rgba(42, 45, 54, 0.9)' : colors.surfaceAlt,
      borderWidth: 1,
      borderColor: dark ? 'rgba(255, 255, 255, 0.16)' : colors.divider,
    },
    pillOpen: { flex: 1 },
    logo: { height: '100%', justifyContent: 'center', paddingRight: 2 },
    tabsWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
    pillDivider: { width: 1, height: 22, marginHorizontal: 6, backgroundColor: dark ? 'rgba(255, 255, 255, 0.18)' : colors.divider },
    side: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 5 },
    divider: { width: 1, height: 22, backgroundColor: dark ? 'rgba(255, 255, 255, 0.16)' : colors.divider },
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
    tabs: { flex: 1, flexDirection: 'row', alignSelf: 'stretch', paddingVertical: 3, gap: 1 },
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
    indicator: {
      position: 'absolute',
      bottom: -10,
      width: 22,
      height: 3,
      borderRadius: 2,
      backgroundColor: brand.coral,
      shadowColor: brand.coral,
      shadowOpacity: 0.9,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 0 },
    },
    langChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      height: 30,
      paddingHorizontal: 8,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: dark ? 'rgba(255, 255, 255, 0.22)' : colors.divider,
      backgroundColor: 'transparent',
    },
    langText: { fontSize: 13, fontWeight: '600', color: colors.text },
  };
});
