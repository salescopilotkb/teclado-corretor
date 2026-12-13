import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import type { GestureResponderEvent, LayoutChangeEvent } from 'react-native';
import { LANGUAGES, getTypingLanguage, nextTypingLanguage, onTypingLanguageChange, t } from '../../i18n';
import type { Lang } from '../../i18n';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { canTranslate } from '../../native/Translator';
import type { MainSystemTab, MenuTab } from '../../types';
import { makeStyles, radius, touchTarget, useColors } from '../theme';
import type { IconName } from './Icon';
import { Icon } from './Icon';
import { KeyconLogo } from './KeyconLogo';
import { MENU_ANIMATION_MS, MENU_EASING, MenuToggle } from './MenuToggle';
import { useCompactKeyboard } from '../hooks/useCompactKeyboard';
import { VoiceTyping } from '../../native/VoiceTyping';
import { chooseTypingLanguage } from '../keyboardSettings';

const BUTTONS: Record<MenuTab, { label: string; icon: IconName }> = {
  // Locker é marca: o mesmo nome nos 3 idiomas (t() não tem tradução para ele)
  files: { label: 'Locker', icon: 'galeria' },
  products: { label: 'Produtos', icon: 'arquivos' },
  shortcuts: { label: 'Atalhos', icon: 'atalhos' },
  agenda: { label: 'Agenda', icon: 'calendario' },
  crm: { label: 'CRM', icon: 'clientes' },
  more: { label: 'Mais', icon: 'mais' },
};

/** Botão 🌐 (voltar ao teclado do sistema): só no Android. */
const SHOW_SWITCH = Platform.OS === 'android';

/** Segurar este tempo num botão: o teclado vibra e o botão descola para ser arrastado. */
const DRAG_HOLD_MS = 1000;
/** Espaço da barra nas pontas (paddingHorizontal de styles.bar). */
const BAR_PADDING = 6;
/** Mexeu o dedo mais que isso antes de segurar: não é toque nem arrasto. */
const TAP_SLOP = 12;

interface Props {
  active: MainSystemTab;
  onChange: (tab: MainSystemTab) => void;
  /** Ordem dos botões escolhida pelo usuário. */
  order: MenuTab[];
  /** Soltou um botão arrastado: a nova ordem (para salvar). */
  onReorder: (order: MenuTab[]) => void;
  /** Nome do catálogo no ramo do usuário ("Imóveis", "Cardápio"...). */
  catalogLabel?: string;
  /** Tradução simultânea aberta (botão ao lado do ícone do teclado). */
  translating: boolean;
  onTranslate: () => void;
  /** Ditado por voz ligado (botão do microfone, entre Traduzir e o teclado; só no Android). */
  dictating: boolean;
  onDictate: () => void;
  /** Botão 🌐: voltar ao teclado padrão do sistema (pergunta antes). */
  onSwitchKeyboard: () => void;
  /** Abas recolhidas pela setinha (antes do logotipo): fica só a linha de cima. */
  menuHidden?: boolean;
  /** Setinha antes do logotipo (sem ela, as abas ficam sempre à vista). */
  onToggleMenu?: () => void;
  /** Altura da linha das abas (a última medida), para animar o recolher. */
  tabsHeight?: number;
  /** A linha das abas foi medida (o teclado encolhe essa altura ao recolher). */
  onTabsHeight?: (height: number) => void;
}

/**
 * Menu do teclado, SEMPRE VISÍVEL no topo:
 *  - em cima, o logotipo KEYCON (à esquerda) e, à direita, o idioma de digitação
 *    (EN/PT/ES: tocar troca o corretor e as sugestões), o 🌐 (só no Android: voltar ao
 *    teclado do sistema, com pergunta antes), Traduzir (tradução simultânea)
 *    e o ícone de teclado (fixo), que alterna entre o teclado de letras e a
 *    última seção usada;
 *  - embaixo, os botões das seções (Arquivos, Produtos, Atalhos, Agenda, CRM,
 *    Mais), com ícone e texto em cinza como no app; o ativo fica coral.
 *
 * Segurar um botão por 1 segundo: o teclado vibra, o botão descola do fundo
 * e acompanha o dedo; soltar em outra posição muda a ordem (fica salva).
 */
export const SystemMenuBar = memo(({ active, onChange, order, onReorder, catalogLabel, translating, onTranslate, dictating, onDictate, onSwitchKeyboard, menuHidden = false, onToggleMenu, tabsHeight = 48, onTabsHeight }: Props) => {
  const colors = useColors();
  const styles = useStyles();
  // Recolher/expandir as abas: a altura delas desliza junto com a do teclado
  const tabsAnim = useRef(new Animated.Value(menuHidden ? 0 : 1)).current;
  const [tabsMounted, setTabsMounted] = useState(!menuHidden);
  const [tabsAnimating, setTabsAnimating] = useState(false);
  const firstTabsRun = useRef(true);
  useEffect(() => {
    if (firstTabsRun.current) {
      firstTabsRun.current = false;
      return;
    }
    setTabsMounted(true);
    setTabsAnimating(true);
    Animated.timing(tabsAnim, {
      toValue: menuHidden ? 0 : 1,
      duration: MENU_ANIMATION_MS,
      easing: MENU_EASING,
      useNativeDriver: false,
    }).start(({ finished }) => {
      if (!finished) return;
      setTabsAnimating(false);
      if (menuHidden) setTabsMounted(false);
    });
  }, [menuHidden, tabsAnim]);
  const toggle = onToggleMenu ? <MenuToggle hidden={menuHidden} onPress={onToggleMenu} /> : null;
  const keyboardActive = active === 'keyboard' && !translating;
  const compact = useCompactKeyboard();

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
    const slot = (width - BAR_PADDING * 2) / itemsRef.current.length;
    return x + BAR_PADDING + slot * (index + 0.5);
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
      if (tapped) onChange(tapped);
    },
    onResponderTerminate: endGesture,
  };

  // Botões da direita (idioma, 🌐, Traduzir, ditado e teclado)
  const headButtons = (
    <>
        {/* Idioma de digitação: tocar troca (o do app, o de venda e o outro) */}
        <LanguageButton />
        {/* Voltar ao teclado padrão do sistema (longe das teclas, para não tocar sem querer).
            Só no Android: no iPhone o 🌐 do próprio sistema já fica embaixo do teclado,
            e a página de teste (web) não tem outro teclado para trocar */}
        {SHOW_SWITCH && (
          <Pressable
            testID="system-btn-switch"
            accessibilityRole="button"
            accessibilityLabel={t('Trocar para o teclado do sistema')}
            hitSlop={6}
            onPress={onSwitchKeyboard}
            style={({ pressed }) => [styles.keyboardBtn, pressed && styles.pressed]}>
            <Icon name="globo" size={20} color={colors.textMuted} />
          </Pressable>
        )}
        {/* Tradução simultânea: escreve no seu idioma, vai traduzido para a conversa */}
        {canTranslate && (
          <Pressable
            testID="system-btn-translate"
            accessibilityRole="button"
            accessibilityLabel={t('Traduzir')}
            accessibilityState={{ selected: translating }}
            hitSlop={6}
            onPress={onTranslate}
            style={({ pressed }) => [styles.keyboardBtn, pressed && styles.pressed]}>
            <Icon name="traduzir" size={22} color={translating ? colors.primary : colors.textMuted} />
          </Pressable>
        )}
        {/* Ditado por voz: fala e o texto vai para a conversa (no iPhone, o ditado é o do sistema) */}
        {VoiceTyping.canDictate && (
          <Pressable
            testID="system-btn-dictate"
            accessibilityRole="button"
            accessibilityLabel={dictating ? t('Parar ditado') : t('Ditar por voz')}
            accessibilityState={{ selected: dictating }}
            hitSlop={6}
            onPress={onDictate}
            style={({ pressed }) => [styles.keyboardBtn, pressed && styles.pressed]}>
            <Icon name="audio" size={21} color={dictating ? colors.primary : colors.textMuted} />
          </Pressable>
        )}
        <Pressable
          testID="system-btn-keyboard"
          accessibilityRole="tab"
          accessibilityLabel={t('Teclado')}
          accessibilityState={{ selected: keyboardActive }}
          hitSlop={6}
          onPress={() => onChange('keyboard')}
          style={({ pressed }) => [styles.keyboardBtn, pressed && styles.pressed]}>
          <Icon name="teclado" size={22} color={keyboardActive ? colors.primary : colors.textMuted} />
        </Pressable>
    </>
  );
  const tabs = (
    <View ref={barRef} style={[styles.bar, compact && styles.barCompact]} onLayout={measureBar} {...responder}>
        {items.map(key => {
          const btn = BUTTONS[key];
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
                lifted && styles.tabLifted,
                lifted && { transform: [{ translateX: dragX }, { translateY: -4 }, { scale: 1.12 }] },
                pressedKey === key && !dragging && styles.pressed,
                !!dragging && !lifted && styles.tabWaiting,
              ]}>
              {/* Igual ao menu do app: cinza; o item ativo fica coral */}
              <Icon name={btn.icon} size={20} color={selected || lifted ? colors.primary : colors.textMuted} />
              <Text style={[styles.label, (selected || lifted) && styles.labelActive]} numberOfLines={1}>
                {label}
              </Text>
            </View>
          );
        })}
    </View>
  );

  // Celular deitado: tudo numa linha só (a setinha, as abas e, à direita, os botões), sem o logotipo
  if (compact) {
    return (
      <View style={[styles.wrap, styles.wrapCompact]} testID="system-menu-bar">
        {toggle}
        {menuHidden ? <View style={styles.flex} /> : tabs}
        {headButtons}
      </View>
    );
  }

  return (
    <View style={styles.wrap} testID="system-menu-bar">
      <View style={[styles.head, !!toggle && styles.headWithToggle]}>
        {/* A setinha vem antes do logotipo, longe do idioma (que fica do outro lado) */}
        {toggle}
        {dragging ? (
          <Text style={styles.dragHint} numberOfLines={1}>
            {t('Arraste para mudar a ordem')}
          </Text>
        ) : (
          <KeyconLogo size={16} />
        )}
        {headButtons}
      </View>
      {tabsMounted && (
        <Animated.View
          style={
            tabsAnimating
              ? {
                  overflow: 'hidden',
                  opacity: tabsAnim,
                  height: tabsAnim.interpolate({ inputRange: [0, 1], outputRange: [0, tabsHeight] }),
                }
              : undefined
          }>
          <View onLayout={e => onTabsHeight?.(e.nativeEvent.layout.height)}>{tabs}</View>
        </Animated.View>
      )}
    </View>
  );
});

/** "EN" / "PT" / "ES": o idioma em que o teclado corrige e sugere; tocar passa para o próximo. */
function LanguageButton() {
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
      style={({ pressed }) => [styles.keyboardBtn, styles.headLeftBtn, pressed && styles.pressed]}>
      <View style={styles.langChip}>
        <Text style={styles.langText}>{lang.toUpperCase()}</Text>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles(colors => ({
  wrap: {
    backgroundColor: colors.bg,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 32,
    paddingLeft: 12,
    paddingRight: 6,
    paddingTop: 2,
  },
  /** Com a setinha na frente: ela encosta na borda, como os botões do outro lado. */
  headWithToggle: { paddingLeft: 2 },
  flex: { flex: 1 },
  dragHint: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.primaryText },
  langChip: {
    minWidth: 30,
    height: 20,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.textMuted,
  },
  langText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4, color: colors.textMuted },
  /** O logotipo fica à esquerda; Traduzir e Teclado juntos à direita. */
  headLeftBtn: { marginLeft: 'auto' },
  keyboardBtn: {
    width: 44,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  bar: {
    flexDirection: 'row',
    paddingHorizontal: 6,
    paddingBottom: 4,
    gap: 4,
  },
  tab: {
    flex: 1,
    minHeight: touchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  /** Celular deitado: menu numa linha só, abas com o ícone ao lado do nome. */
  wrapCompact: { flexDirection: 'row', alignItems: 'center', paddingRight: 4 },
  barCompact: { flex: 1, paddingBottom: 0, paddingVertical: 2 },
  tabCompact: { flexDirection: 'row', minHeight: 34, gap: 6, paddingVertical: 2 },
  /** Botão "descolado": mais alto, com sombra, por cima dos outros e seguindo o dedo. */
  tabLifted: {
    zIndex: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.primary,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  /** Os outros botões ficam mais apagados enquanto um é arrastado. */
  tabWaiting: { opacity: 0.6 },
  pressed: {
    opacity: 0.7,
  },
  label: {
    color: colors.textMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  labelActive: {
    color: colors.primaryText,
    fontWeight: '600',
  },
}));
