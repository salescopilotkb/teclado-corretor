/**
 * Prévia do teclado em Configurações do teclado › Ordem das abas do menu: o teclado
 * desenhado como ele fica (os botões do menu, a barra de sugestões e as teclas).
 * A pessoa arrasta um ícone para o lado e solta no lugar novo; a ordem vale na hora no
 * teclado de verdade (é a mesma configuração que o teclado lê).
 *
 * Tocar numa aba abre ali embaixo os itens dela (pastas, produtos, atalhos, compromissos,
 * clientes), que também se arrastam; tocar de novo mostra o teclado outra vez.
 *
 * O gesto só começa quando o dedo anda para o lado (para cima e para baixo a página
 * rola normalmente). Leitor de tela: cada aba tem "mover para a esquerda/direita".
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import { KeyconMark } from '../../keyboard/components/KeyconLogo';
import { MENU_ICON_DARK, MenuCard } from '../../keyboard/components/MenuCard';
import { MENU_BUTTONS, MENU_CARD_HEIGHT, MENU_CARD_RADIUS, MENU_HEIGHT, MENU_ITEM_RADIUS, MENU_PAD_X, MENU_PAD_Y, menuLabelSize } from '../../keyboard/components/SystemMenuBar';
import { makeStyles, radius } from '../../keyboard/theme';
import type { MenuTab } from '../../types';
import type { DragScroll } from '../../keyboard/components/Reorder';
import { KeyboardTabPanel } from './KeyboardTabPanel';

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];

interface Props {
  order: MenuTab[];
  onChange: (order: MenuTab[]) => void;
  /** Nome do catálogo no ramo ("Imóveis", "Cardápio"...), como no teclado. */
  catalogLabel?: string;
  /** Arrastando: a página não rola. */
  onDragChange?: (dragging: boolean) => void;
  /** A rolagem da página em volta (a lista da aba fica no fluxo dela). */
  scroll?: DragScroll;
}

export function MenuOrderPreview({ order, onChange, catalogLabel, onDragChange, scroll }: Props) {
  const styles = useStyles();
  // A prévia é mais estreita que o teclado: a tela menos as margens da tela e do cartão
  const labelSize = menuLabelSize(useWindowDimensions().width - 80);
  // A ordem na tela acompanha o dedo; grava ao soltar
  const [items, setItems] = useState<MenuTab[]>(order);
  useEffect(() => setItems(order), [order]);
  const [dragging, setDragging] = useState<MenuTab | null>(null);
  const [dragX, setDragX] = useState(0);
  /** Aba aberta para organizar o que tem dentro. */
  const [selected, setSelected] = useState<MenuTab | null>(null);
  /** A barra das abas: tamanho no layout e na tela (na web o simulador pode estar reduzido). */
  const tabsRef = useRef<View>(null);
  const box = useRef({ x: 0, width: 0, layoutWidth: 0 });
  const measure = () =>
    tabsRef.current?.measureInWindow((x, _y, width) => {
      if (width > 0) box.current = { ...box.current, x, width };
    });
  const drag = useRef<{ key: MenuTab; from: number; start: MenuTab[]; now: MenuTab[]; pressX: number } | null>(null);
  /** Onde o dedo encostou (o PanResponder zera o dx ao pegar o gesto, então guardamos antes). */
  const pressX = useRef(0);
  const latest = useRef({ items, onChange, onDragChange });
  latest.current = { items, onChange, onDragChange };

  // A barra inteira recebe o gesto (a aba é a do ponto onde o dedo encostou)
  const responder = useMemo(() => {
    const horizontal = (g: { dx: number; dy: number; moveX: number }) => {
      const yes = Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy) * 1.2;
      if (yes) pressX.current = g.moveX - g.dx;
      return yes;
    };
    const finish = () => {
      const d = drag.current;
      drag.current = null;
      setDragging(null);
      setDragX(0);
      latest.current.onDragChange?.(false);
      if (d && d.now.join() !== d.start.join()) latest.current.onChange(d.now);
    };
    /** A aba acompanha o dedo e a ordem muda conforme passa pelas outras. */
    const follow = (g: { moveX: number }) => {
      const d = drag.current;
      if (!d) return;
      const dx = g.moveX - d.pressX;
      const { width, layoutWidth } = box.current;
      const size = width / d.start.length;
      const to = Math.max(0, Math.min(d.start.length - 1, d.from + Math.round(dx / size)));
      const next = d.start.filter(k => k !== d.key);
      next.splice(to, 0, d.key);
      d.now = next;
      setItems(next);
      // Continua grudado no dedo (deslocado do lugar novo), na escala do layout
      const scale = layoutWidth && width ? layoutWidth / width : 1;
      setDragX((dx - (to - d.from) * size) * scale);
    };
    return PanResponder.create({
      // Só pega o gesto quando o dedo anda para o lado (para cima e para baixo a página rola)
      onMoveShouldSetPanResponder: (_e, g) => horizontal(g),
      onMoveShouldSetPanResponderCapture: (_e, g) => horizontal(g),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (_e, g) => {
        const list = latest.current.items;
        const { x, width } = box.current;
        if (!width || !list.length) return;
        // Onde o dedo encostou (guardado antes de o gesto ser pego)
        const startX = pressX.current;
        const from = Math.max(0, Math.min(list.length - 1, Math.floor(((startX - x) / width) * list.length)));
        drag.current = { key: list[from], from, start: list, now: list, pressX: startX };
        setDragging(list[from]);
        setDragX(0);
        latest.current.onDragChange?.(true);
        // O primeiro passo já conta (o gesto só é pego depois que o dedo andou)
        follow(g);
      },
      onPanResponderMove: (_e, g) => follow(g),
      onPanResponderRelease: finish,
      onPanResponderTerminate: finish,
    });
  }, []);

  /** Leitor de tela: uma posição para o lado. */
  const step = (key: MenuTab, delta: number) => {
    const from = items.indexOf(key);
    const to = from + delta;
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(from, 1);
    next.splice(to, 0, key);
    onChange(next);
  };

  return (
    <View style={styles.keyboard} testID="menu-order-preview">
      {/* O menu: o cartão com o K e as abas, como no teclado */}
      <View style={styles.menu}>
        <View style={styles.card}>
          <MenuCard dark radius={MENU_CARD_RADIUS} />
          <View style={styles.logo}>
            <KeyconMark size={23} />
          </View>
          <View style={styles.divider} />
          <View
            ref={tabsRef}
            style={styles.tabs}
            {...responder.panHandlers}
            onLayout={(e: LayoutChangeEvent) => {
              box.current.layoutWidth = e.nativeEvent.layout.width;
              measure();
            }}
            onTouchStart={measure}>
            {items.map(key => {
              const btn = MENU_BUTTONS[key];
              const label = key === 'products' && catalogLabel ? catalogLabel : t(btn.label);
              const lifted = key === dragging;
              const open = key === selected;
              return (
                <Pressable
                  key={key}
                  testID={`menu-order-${key}`}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: open }}
                  onPress={() => setSelected(now => (now === key ? null : key))}
                  accessibilityLabel={label}
                  accessibilityHint={t('Toque para organizar o que tem dentro; arraste para o lado para mudar a ordem')}
                  accessibilityActions={[
                    { name: 'decrement', label: t('Mover para a esquerda') },
                    { name: 'increment', label: t('Mover para a direita') },
                  ]}
                  onAccessibilityAction={e => step(key, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
                  style={[
                    styles.tab,
                    open && styles.tabOpen,
                    lifted && styles.tabLifted,
                    lifted && { transform: [{ translateX: dragX }, { translateY: -4 }, { scale: 1.12 }] },
                    !!dragging && !lifted && styles.tabWaiting,
                  ]}>
                  <Icon name={btn.icon} size={24} color={MENU_ICON_DARK} strokeWidth={1.6} />
                  <Text style={[styles.tabLabel, { fontSize: labelSize }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} allowFontScaling={false}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Aba aberta: os itens dela, para organizar. Nenhuma: o resto do teclado, como ele fica */}
      {selected ? (
        <KeyboardTabPanel key={selected} tab={selected} onDragChange={onDragChange} scroll={scroll} />
      ) : (
        <>
          <View style={styles.suggestions} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {['Olá', 'Bom dia', 'Obrigado'].map(w => (
              <Text key={w} style={styles.suggestion} numberOfLines={1}>
                {t(w)}
              </Text>
            ))}
          </View>
          <View style={styles.keys} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {KEY_ROWS.map(row => (
              <View key={row} style={styles.keyRow}>
                {row.split('').map(k => (
                  <View key={k} style={styles.key}>
                    <Text style={styles.keyLabel}>{k}</Text>
                  </View>
                ))}
              </View>
            ))}
            <View style={styles.keyRow}>
              <View style={[styles.key, styles.keyWide]}>
                <Text style={styles.keyLabel}>123</Text>
              </View>
              <View style={[styles.key, styles.space]} />
              <View style={[styles.key, styles.keyWide, styles.keyCoral]}>
                <Icon name="enter" size={17} color={MENU_ICON_DARK} strokeWidth={2} />
              </View>
            </View>
          </View>
        </>
      )}
    </View>
  );
}

// Sempre grafite (como a moldura do Locker): o teclado escuro em qualquer tema do app
const useStyles = makeStyles(() => ({
  keyboard: {
    backgroundColor: '#141416',
    borderRadius: radius.lg,
    paddingBottom: 8,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  menu: { height: MENU_HEIGHT, paddingHorizontal: MENU_PAD_X, paddingTop: MENU_PAD_Y },
  card: { flexDirection: 'row', alignItems: 'center', height: MENU_CARD_HEIGHT, paddingRight: 5 },
  logo: { width: 46, alignItems: 'center', justifyContent: 'center' },
  divider: { width: 1, height: 27, marginRight: 3, backgroundColor: 'rgba(255, 220, 210, 0.3)' },
  tabs: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', paddingVertical: 4 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 1, borderRadius: MENU_ITEM_RADIUS },
  tabLabel: { color: '#F5F6F8', fontSize: 11, lineHeight: 14, fontWeight: '500' },
  tabLifted: {
    zIndex: 10,
    backgroundColor: '#4A3A38',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  tabOpen: { backgroundColor: 'rgba(241, 120, 96, 0.24)' },
  tabWaiting: { opacity: 0.6 },
  suggestions: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 8 },
  suggestion: { color: '#F5F6F8', fontSize: 13 },
  keys: { paddingHorizontal: MENU_PAD_X, gap: 6 },
  keyRow: { flexDirection: 'row', justifyContent: 'center', gap: 4 },
  key: { flex: 1, maxWidth: 34, height: 36, borderRadius: 9, backgroundColor: '#35373A', borderWidth: StyleSheet.hairlineWidth, borderColor: '#66686C', alignItems: 'center', justifyContent: 'center' },
  keyLabel: { color: '#F5F6F8', fontSize: 14 },
  keyWide: { maxWidth: 64 },
  keyCoral: { backgroundColor: '#3B3234', borderColor: '#8E7672' },
  space: { maxWidth: 999, flex: 4 },
}));
