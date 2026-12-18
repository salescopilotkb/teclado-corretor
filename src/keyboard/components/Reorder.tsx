/**
 * Arrastar e soltar para mudar a ordem, em listas e em grades (miniaturas do Locker).
 * Usado no teclado e na prévia do teclado dentro do app.
 *
 *  - Segurar um item o "levanta" (com uma vibração); arrastar leva ele junto com o dedo,
 *    os outros abrem espaço e soltar grava a ordem. Perto da borda a lista rola sozinha.
 *  - Também dá para usar um pegador (<ReorderHandle>), que levanta na hora.
 *  - O toque normal, os botões do item e a rolagem continuam como sempre.
 *
 * Só com o que vem no React Native (PanResponder e Animated). Durante o arrasto só o item
 * levantado e os vizinhos que abrem espaço se mexem: a lista não é redesenhada.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, PanResponder, Platform, View } from 'react-native';
import type { FlatListProps, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView, StyleProp, ViewStyle } from 'react-native';
import { t } from '../../i18n';
import { KeyboardBridge } from '../../native/KeyboardBridge';

/** Quanto tempo segurar para levantar o item. */
export const HOLD_TO_LIFT_MS = 350;
/** O dedo treme um pouco ao segurar: só depois disto é arrasto. */
const MOVE_SLOP = 5;
/** Rolagem automática: distância da borda e velocidade máxima (por passo de 16 ms). */
const EDGE = 44;
const EDGE_SPEED = 9;

/** Na web, arrastar não pode selecionar o texto. */
const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none' } : {}) as ViewStyle;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

// ── Rolagem da lista durante o arrasto ─────────────────────────────────────

type Scroller = {
  scrollTo?: ScrollView['scrollTo'];
  scrollToOffset?: (p: { offset: number; animated?: boolean }) => void;
  setNativeProps?: (props: object) => void;
};

export interface DragScroll {
  /** A moldura da lista na tela (uma View em volta dela). */
  boxRef: React.RefObject<View>;
  /** Vai no ScrollView ou no FlatList. */
  props: {
    ref: (node: unknown) => void;
    scrollEnabled: boolean;
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
    scrollEventThrottle: number;
    onContentSizeChange: (w: number, h: number) => void;
  };
  lock: (on: boolean) => void;
  offset: () => number;
  scrollBy: (dy: number, viewHeight: number) => void;
}

/** Uma lista que rola: várias áreas de arrastar podem usar a mesma (pastas e arquivos). */
export function useDragScroll(): DragScroll {
  const node = useRef<Scroller | null>(null);
  const boxRef = useRef<View>(null);
  const offset = useRef(0);
  const content = useRef(0);
  const [locked, setLocked] = useState(false);
  const fixed = useMemo(
    () => ({
      ref: (n: unknown) => {
        node.current = n as Scroller | null;
      },
      onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
        offset.current = e.nativeEvent.contentOffset.y;
      },
      scrollEventThrottle: 32,
      onContentSizeChange: (_w: number, h: number) => {
        content.current = h;
      },
      offset: () => offset.current,
      /**
       * Trava a rolagem JÁ, direto na lista nativa: esperar o React redesenhar deixava a
       * rolagem do iPhone pegar o dedo antes (o item caía e o arrasto não acontecia).
       */
      lockNow: (on: boolean) => {
        node.current?.setNativeProps?.({ scrollEnabled: !on });
      },
      scrollBy: (dy: number, viewHeight: number) => {
        const to = Math.max(0, Math.min(Math.max(0, content.current - viewHeight), offset.current + dy));
        if (to === offset.current) return;
        offset.current = to;
        if (node.current?.scrollToOffset) node.current.scrollToOffset({ offset: to, animated: false });
        else node.current?.scrollTo?.({ y: to, animated: false });
      },
    }),
    [],
  );
  return {
    boxRef,
    props: {
      ref: fixed.ref,
      onScroll: fixed.onScroll,
      scrollEventThrottle: fixed.scrollEventThrottle,
      onContentSizeChange: fixed.onContentSizeChange,
      scrollEnabled: !locked,
    },
    lock: (on: boolean) => {
      fixed.lockNow(on);
      setLocked(on);
    },
    offset: fixed.offset,
    scrollBy: fixed.scrollBy,
  };
}

// ── O arrasto ──────────────────────────────────────────────────────────────

interface Options<T extends { id: string }> {
  items: T[];
  /** Soltou num lugar novo: a lista na ordem nova. */
  onReorder: (items: T[]) => void;
  scroll: DragScroll;
  /** Miniaturas lado a lado (todas do mesmo tamanho). */
  grid?: boolean;
  /** Só para olhar (Locker da empresa, modo de seleção...). */
  disabled?: boolean;
  /** Começou ou terminou de arrastar (a página em volta para de rolar). */
  onDragChange?: (dragging: boolean) => void;
}

export interface Reorder<T> {
  /** Os itens na ordem da tela (a nova vale na hora, antes de a gravação voltar). */
  items: T[];
  /** Vai na View em volta da lista: é ela que segue o dedo. */
  panHandlers: object;
  /** Levanta o item (segurou). Com `hold`, continuar parado mais `ms` faz outra coisa (selecionar). */
  lift: (id: string, hold?: { ms: number; run: () => void }) => void;
  /** Soltou sem arrastar. */
  release: () => void;
  context: DragContextValue;
}

interface DragContextValue {
  activeId: string | null;
  grid: boolean;
  position: Animated.ValueXY;
  shiftOf: (id: string) => Animated.ValueXY;
  layout: (id: string, box: Box) => void;
  step: (id: string, delta: number) => void;
  lift: (id: string) => void;
  release: () => void;
  disabled: boolean;
}

const DragContext = createContext<DragContextValue | null>(null);

export function useReorder<T extends { id: string }>({ items, onReorder, scroll, grid = false, disabled = false, onDragChange }: Options<T>): Reorder<T> {
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Ordem recém-solta: vale na tela até os dados gravados voltarem. */
  const [pending, setPending] = useState<string[] | null>(null);
  const signature = items.map(i => i.id).join('|');
  useEffect(() => setPending(null), [signature]);
  useEffect(() => {
    if (!pending) return;
    const timer = setTimeout(() => setPending(null), 1500);
    return () => clearTimeout(timer);
  }, [pending]);
  const shown = useMemo(() => {
    if (!pending) return items;
    const at = new Map(pending.map((id, i) => [id, i]));
    return [...items].sort((a, b) => (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0));
  }, [items, pending]);

  const position = useRef(new Animated.ValueXY()).current;
  const shifts = useRef(new Map<string, Animated.ValueXY>()).current;
  const layouts = useRef(new Map<string, Box>()).current;
  const latest = useRef({ shown, onReorder, scroll, grid, disabled, onDragChange });
  latest.current = { shown, onReorder, scroll, grid, disabled, onDragChange };

  const engine = useMemo(() => {
    interface Drag {
      id: string;
      from: number;
      to: number;
      /** O gesto já é nosso (o dedo andou). */
      moving: boolean;
      dx: number;
      dy: number;
      startOffset: number;
      /** Moldura da lista na tela e layout ÷ tela (na web o simulador pode estar reduzido). */
      box: Box | null;
      scale: number;
      fingerY: number;
    }
    let drag: Drag | null = null;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    let releaseTimer: ReturnType<typeof setTimeout> | undefined;
    let edgeTimer: ReturnType<typeof setInterval> | undefined;

    const shiftOf = (id: string) => {
      let value = shifts.get(id);
      if (!value) {
        value = new Animated.ValueXY();
        shifts.set(id, value);
      }
      return value;
    };

    /** Espaço que o item ocupa na lista: a altura mais o vão até o vizinho. */
    const sizeOf = (index: number): number | null => {
      const list = latest.current.shown;
      const box = layouts.get(list[index]?.id);
      if (!box) return null;
      const next = layouts.get(list[index + 1]?.id);
      const previous = layouts.get(list[index - 1]?.id);
      const gap = next ? next.y - box.y - box.height : previous ? box.y - previous.y - previous.height : 0;
      return box.height + Math.max(0, gap);
    };

    /** Em que lugar o item cai, pelo tanto que andou. */
    const targetFor = (d: Drag, x: number, y: number): number => {
      const list = latest.current.shown;
      if (latest.current.grid) {
        const home = layouts.get(d.id);
        if (!home) return d.from;
        let best = d.from;
        let distance = Infinity;
        list.forEach((item, i) => {
          const box = layouts.get(item.id);
          if (!box) return;
          const far = Math.hypot(box.x - home.x - x, box.y - home.y - y);
          if (far < distance) {
            distance = far;
            best = i;
          }
        });
        return best;
      }
      let to = d.from;
      let walked = 0;
      const direction = y > 0 ? 1 : -1;
      for (let i = d.from + direction; i >= 0 && i < list.length; i += direction) {
        const size = sizeOf(i);
        if (size === null) break;
        walked += size;
        if (Math.abs(y) <= walked - size / 2) break;
        to = i;
      }
      return to;
    };

    /** Os outros abrem espaço para o item. */
    const openSpace = (d: Drag, previous: number) => {
      const list = latest.current.shown;
      const size = sizeOf(d.from) ?? 0;
      const low = Math.min(d.from, d.to, previous);
      const high = Math.max(d.from, d.to, previous);
      for (let i = low; i <= high; i++) {
        if (i === d.from) continue;
        const id = list[i].id;
        const slot = d.from < d.to && i > d.from && i <= d.to ? i - 1 : d.from > d.to && i < d.from && i >= d.to ? i + 1 : i;
        let toValue = { x: 0, y: (slot - i) * size };
        if (latest.current.grid) {
          const mine = layouts.get(id);
          const other = layouts.get(list[slot]?.id);
          toValue = mine && other ? { x: other.x - mine.x, y: other.y - mine.y } : { x: 0, y: 0 };
        }
        Animated.timing(shiftOf(id), { toValue, duration: 150, useNativeDriver: false }).start();
      }
    };

    const follow = () => {
      const d = drag;
      if (!d) return;
      const x = latest.current.grid ? d.dx * d.scale : 0;
      const y = d.dy * d.scale + latest.current.scroll.offset() - d.startOffset;
      position.setValue({ x, y });
      const to = targetFor(d, x, y);
      if (to !== d.to) {
        const previous = d.to;
        d.to = to;
        openSpace(d, previous);
      }
    };

    /** Dedo perto da borda de cima ou de baixo: a lista rola sozinha. */
    const edge = () => {
      const d = drag;
      if (!d?.moving || !d.box) return;
      const top = d.fingerY - d.box.y;
      const bottom = d.box.y + d.box.height - d.fingerY;
      // No teclado cabem só 2 ou 3 itens: a faixa da borda encolhe junto, e só rola para o lado do arrasto
      const zone = Math.min(EDGE, d.box.height * 0.2);
      const force = top < zone && d.dy < 0 ? -(1 - Math.max(0, top) / zone) : bottom < zone && d.dy > 0 ? 1 - Math.max(0, bottom) / zone : 0;
      if (!force) return;
      latest.current.scroll.scrollBy(force * EDGE_SPEED, d.box.height * d.scale);
      follow();
    };

    const finish = (commit: boolean) => {
      clearTimeout(holdTimer);
      clearTimeout(releaseTimer);
      clearInterval(edgeTimer);
      const d = drag;
      if (!d) return;
      drag = null;
      const list = latest.current.shown;
      setActiveId(null);
      latest.current.scroll.lock(false);
      latest.current.onDragChange?.(false);
      position.setValue({ x: 0, y: 0 });
      shifts.forEach(v => {
        v.stopAnimation();
        v.setValue({ x: 0, y: 0 });
      });
      if (!commit || !d.moving || d.to === d.from) return;
      const next = [...list];
      const [moved] = next.splice(d.from, 1);
      next.splice(d.to, 0, moved);
      setPending(next.map(i => i.id));
      latest.current.onReorder(next);
    };

    const lift = (id: string, hold?: { ms: number; run: () => void }) => {
      const { shown: list, scroll: s } = latest.current;
      const from = list.findIndex(i => i.id === id);
      if (latest.current.disabled || drag || from < 0) return;
      const d: Drag = { id, from, to: from, moving: false, dx: 0, dy: 0, startOffset: s.offset(), box: null, scale: 1, fingerY: 0 };
      drag = d;
      s.lock(true);
      s.boxRef.current?.measure((_x, _y, width, height, pageX, pageY) => {
        d.box = { x: pageX, y: pageY, width, height };
        // Na web a tela pode estar reduzida: o dedo anda em pixels da tela
        if (Platform.OS === 'web') {
          const rect = (s.boxRef.current as unknown as { getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | null)?.getBoundingClientRect?.();
          if (rect && rect.height > 0 && height > 0) {
            d.scale = height / rect.height;
            d.box = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
          }
        }
      });
      position.setValue({ x: 0, y: 0 });
      setActiveId(id);
      latest.current.onDragChange?.(true);
      KeyboardBridge.hapticLongPress();
      if (hold) {
        holdTimer = setTimeout(() => {
          if (!drag || drag.moving) return;
          finish(false);
          hold.run();
        }, hold.ms);
      }
    };

    const pan = PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => !!drag && (drag.moving || Math.abs(g.dx) + Math.abs(g.dy) > MOVE_SLOP),
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: () => {
        if (!drag) return;
        clearTimeout(holdTimer);
        clearTimeout(releaseTimer);
        drag.moving = true;
        edgeTimer = setInterval(edge, 16);
      },
      onPanResponderMove: (_e, g) => {
        if (!drag) return;
        drag.dx = g.dx;
        drag.dy = g.dy;
        drag.fingerY = g.moveY;
        follow();
      },
      onPanResponderRelease: () => finish(true),
      onPanResponderTerminate: () => finish(false),
    });

    return {
      pan,
      lift,
      shiftOf,
      /** O item avisou que o dedo saiu: se não foi para virar arrasto, desfaz. */
      release: () => {
        if (!drag || drag.moving) return;
        clearTimeout(releaseTimer);
        releaseTimer = setTimeout(() => {
          if (drag && !drag.moving) finish(false);
        }, 60);
      },
      layout: (id: string, box: Box) => {
        layouts.set(id, box);
      },
      /** Leitor de tela: uma posição para cima ou para baixo. */
      step: (id: string, delta: number) => {
        const list = latest.current.shown;
        const from = list.findIndex(i => i.id === id);
        const to = from + delta;
        if (latest.current.disabled || from < 0 || to < 0 || to >= list.length) return;
        const next = [...list];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        setPending(next.map(i => i.id));
        latest.current.onReorder(next);
      },
      cancel: () => finish(false),
    };
  }, [layouts, position, shifts]);

  // A tela saiu no meio do arrasto (o teclado trocou de aba, o item abriu...)
  useEffect(() => () => engine.cancel(), [engine]);

  const context = useMemo<DragContextValue>(
    () => ({
      activeId,
      grid,
      disabled,
      position,
      shiftOf: engine.shiftOf,
      layout: engine.layout,
      step: engine.step,
      lift: engine.lift,
      release: engine.release,
    }),
    [activeId, disabled, engine, grid, position],
  );

  return { items: shown, panHandlers: engine.pan.panHandlers, lift: engine.lift, release: engine.release, context };
}

/** Dá aos itens de dentro o arrasto da lista. */
export const ReorderArea = ({ reorder, children, style, testID }: { reorder: Reorder<unknown>; children: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) => (
  <DragContext.Provider value={reorder.context}>
    <View {...reorder.panHandlers} style={style} testID={testID}>
      {children}
    </View>
  </DragContext.Provider>
);

/** Um lugar da lista: segue o dedo quando é o levantado; senão, abre espaço. */
export function ReorderItem({ id, style, onLayout, children }: { id: string; style?: StyleProp<ViewStyle>; onLayout?: (e: LayoutChangeEvent) => void; children?: React.ReactNode }) {
  const drag = useContext(DragContext);
  const layout = drag?.layout;
  const measured = useCallback(
    (e: LayoutChangeEvent) => {
      layout?.(id, e.nativeEvent.layout);
      onLayout?.(e);
    },
    [id, layout, onLayout],
  );
  if (!drag) {
    return (
      <View style={style} onLayout={onLayout}>
        {children}
      </View>
    );
  }
  const active = drag.activeId === id;
  const at = active ? drag.position : drag.shiftOf(id);
  return (
    <Animated.View
      onLayout={measured}
      accessibilityActions={drag.disabled ? undefined : [{ name: 'increment', label: t('Descer') }, { name: 'decrement', label: t('Subir') }]}
      onAccessibilityAction={e => drag.step(id, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      style={[
        style,
        NO_SELECT,
        active
          ? { zIndex: 10, elevation: 10, opacity: 0.95, transform: [{ translateX: at.x }, { translateY: at.y }, { scale: drag.grid ? 1.08 : 1.03 }] }
          : { transform: [{ translateX: at.x }, { translateY: at.y }] },
      ]}>
      {children}
    </Animated.View>
  );
}

/** As três listrinhas: encostar e arrastar move na hora, sem segurar. */
export function ReorderHandle({ id, color = '#8C93A1' }: { id: string; color?: string }) {
  const drag = useContext(DragContext);
  const latest = useRef(drag);
  latest.current = drag;
  const responder = useMemo(
    () => ({
      onStartShouldSetResponder: () => true,
      // true = no Android, a página não rouba o gesto
      onResponderGrant: () => {
        latest.current?.lift(id);
        return true;
      },
      onResponderRelease: () => latest.current?.release(),
      onResponderTerminate: () => latest.current?.release(),
      onResponderTerminationRequest: () => true,
    }),
    [id],
  );
  return (
    <View
      {...responder}
      testID={`reorder-handle-${id}`}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('Arrastar para mudar a ordem')}
      accessibilityActions={[{ name: 'increment', label: t('Descer') }, { name: 'decrement', label: t('Subir') }]}
      onAccessibilityAction={e => latest.current?.step(id, e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      hitSlop={6}
      style={{ width: 34, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 1, 2].map(i => (
        <View key={i} style={{ width: 18, height: 2.5, borderRadius: 2, marginVertical: 1.75, backgroundColor: color }} />
      ))}
    </View>
  );
}

// ── FlatList pronto (listas longas: só monta o que aparece) ────────────────

type CellProps = { item: { id: string }; style?: StyleProp<ViewStyle>; onLayout?: (e: LayoutChangeEvent) => void; children?: React.ReactNode };
const Cell = ({ item, style, onLayout, children }: CellProps) => (
  <ReorderItem id={item.id} style={style} onLayout={onLayout}>
    {children}
  </ReorderItem>
);

/** O que vai no toque do item: segurar levanta, soltar sem arrastar desfaz. */
export interface LiftProps {
  onLongPress: () => void;
  onPressOut: () => void;
  delayLongPress: number;
}

interface ListProps<T extends { id: string }> extends Omit<FlatListProps<T>, 'data' | 'renderItem' | 'keyExtractor' | 'CellRendererComponent'> {
  data: T[];
  onReorder: (items: T[]) => void;
  renderRow: (item: T, lift: LiftProps) => React.ReactElement;
  disabled?: boolean;
}

export function ReorderFlatList<T extends { id: string }>({ data, onReorder, renderRow, disabled, ...rest }: ListProps<T>) {
  const scroll = useDragScroll();
  const reorder = useReorder({ items: data, onReorder, scroll, disabled });
  return (
    <DragContext.Provider value={reorder.context}>
      <View ref={scroll.boxRef} collapsable={false} style={{ flex: 1 }} {...reorder.panHandlers}>
        <FlatList
          {...rest}
          {...(scroll.props as object)}
          data={reorder.items}
          keyExtractor={item => item.id}
          CellRendererComponent={Cell as never}
          renderItem={({ item }) => renderRow(item, liftProps(reorder, item.id))}
        />
      </View>
    </DragContext.Provider>
  );
}

export function liftProps(reorder: Pick<Reorder<unknown>, 'lift' | 'release'>, id: string, hold?: { ms: number; run: () => void }): LiftProps {
  return { onLongPress: () => reorder.lift(id, hold), onPressOut: reorder.release, delayLongPress: HOLD_TO_LIFT_MS };
}
