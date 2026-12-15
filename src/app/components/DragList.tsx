/**
 * Lista que se reorganiza arrastando com o dedo (para cima e para baixo).
 *
 * Cada linha recebe um "pegador" (as três listrinhas): encostar nele e arrastar leva a
 * linha junto com o dedo, e as outras abrem espaço. Soltar grava a ordem nova
 * (`onReorder`). Funciona no Android, no iPhone e na web (mouse), só com o que já vem no
 * React Native (PanResponder e Animated), sem biblioteca a mais.
 *
 * Enquanto arrasta, avisa (`onDragChange`) para a tela travar a rolagem da página.
 * Leitor de tela: o pegador tem as ações "subir" e "descer".
 */
import React, { useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, View } from 'react-native';
import type { ViewStyle } from 'react-native';

/** Na web, arrastar não pode selecionar o texto das linhas. */
const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none' } : {}) as ViewStyle;
import type { LayoutChangeEvent } from 'react-native';
import { t } from '../../i18n';

interface RowInfo {
  index: number;
  /** Esta linha está sendo arrastada agora. */
  dragging: boolean;
  /** O pegador pronto (já com o gesto): coloque onde quiser na linha. */
  handle: React.ReactNode;
}

interface Props<T> {
  items: T[];
  keyOf: (item: T) => string;
  renderItem: (item: T, info: RowInfo) => React.ReactNode;
  /** Soltou numa posição nova: a lista na ordem nova. */
  onReorder: (items: T[]) => void;
  onDragChange?: (dragging: boolean) => void;
  /** Espaço entre as linhas (o mesmo do estilo delas), para a conta das posições. */
  gap?: number;
  /** Cor das listrinhas do pegador. */
  handleColor?: string;
  testID?: string;
}

export function DragList<T>({ items, keyOf, renderItem, onReorder, onDragChange, gap = 0, handleColor = '#8C93A1', testID }: Props<T>) {
  const heights = useRef<Record<string, number>>({});
  const shifts = useRef<Record<string, Animated.Value>>({});
  const dragY = useRef(new Animated.Value(0)).current;
  const [dragKey, setDragKey] = useState<string | null>(null);
  const drag = useRef<{ key: string; from: number; to: number } | null>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  /** Layout ÷ tela: na web o simulador pode estar reduzido (o dedo anda em pixels da tela). */
  const listRef = useRef<View>(null);
  const layoutHeight = useRef(0);
  const scale = useRef(1);
  const measure = () =>
    listRef.current?.measureInWindow((_x, _y, _w, height) => {
      if (height > 0 && layoutHeight.current > 0) scale.current = layoutHeight.current / height;
    });

  const shiftOf = (key: string) => {
    if (!shifts.current[key]) shifts.current[key] = new Animated.Value(0);
    return shifts.current[key];
  };
  const heightOf = (key: string) => (heights.current[key] ?? 48) + gap;

  /** Para onde a linha arrastada vai, pelo tanto que o dedo andou. */
  const targetFor = (from: number, dy: number): number => {
    const keys = itemsRef.current.map(keyOf);
    let to = from;
    if (dy > 0) {
      let acc = 0;
      for (let i = from + 1; i < keys.length; i++) {
        acc += heightOf(keys[i]);
        if (dy > acc - heightOf(keys[i]) / 2) to = i;
        else break;
      }
    } else if (dy < 0) {
      let acc = 0;
      for (let i = from - 1; i >= 0; i--) {
        acc += heightOf(keys[i]);
        if (-dy > acc - heightOf(keys[i]) / 2) to = i;
        else break;
      }
    }
    return to;
  };

  /** As outras linhas abrem espaço (sobem ou descem a altura da arrastada). */
  const layoutShifts = (from: number, to: number, key: string) => {
    const size = heightOf(key);
    itemsRef.current.forEach((item, i) => {
      const k = keyOf(item);
      if (k === key) return;
      let value = 0;
      if (from < to && i > from && i <= to) value = -size;
      if (from > to && i < from && i >= to) value = size;
      Animated.timing(shiftOf(k), { toValue: value, duration: 140, useNativeDriver: false }).start();
    });
  };

  const start = (key: string) => {
    const from = itemsRef.current.findIndex(item => keyOf(item) === key);
    if (from < 0) return;
    drag.current = { key, from, to: from };
    dragY.setValue(0);
    setDragKey(key);
    onDragChange?.(true);
  };
  const move = (dy: number) => {
    const d = drag.current;
    if (!d) return;
    dy *= scale.current;
    dragY.setValue(dy);
    const to = targetFor(d.from, dy);
    if (to !== d.to) {
      d.to = to;
      layoutShifts(d.from, to, d.key);
    }
  };
  const end = () => {
    const d = drag.current;
    drag.current = null;
    setDragKey(null);
    onDragChange?.(false);
    // Tudo volta ao lugar (sem animação): a lista já vem redesenhada na ordem nova
    dragY.setValue(0);
    Object.values(shifts.current).forEach(v => v.setValue(0));
    if (!d || d.from === d.to) return;
    const next = [...itemsRef.current];
    const [moved] = next.splice(d.from, 1);
    next.splice(d.to, 0, moved);
    onReorder(next);
  };
  /** Leitor de tela: sobe ou desce uma posição. */
  const step = (key: string, delta: number) => {
    const list = itemsRef.current;
    const from = list.findIndex(item => keyOf(item) === key);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= list.length) return;
    const next = [...list];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    onReorder(next);
  };

  return (
    <View
      testID={testID}
      ref={listRef}
      onLayout={e => {
        layoutHeight.current = e.nativeEvent.layout.height;
        measure();
      }}
      onTouchStart={measure}>
      {items.map((item, index) => {
        const key = keyOf(item);
        const dragging = key === dragKey;
        return (
          <Animated.View
            key={key}
            onLayout={(e: LayoutChangeEvent) => {
              heights.current[key] = e.nativeEvent.layout.height;
            }}
            style={[
              NO_SELECT,
              dragging
                ? { zIndex: 10, elevation: 10, transform: [{ translateY: dragY }, { scale: 1.02 }], shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 10, shadowOffset: { width: 0, height: 6 } }
                : { transform: [{ translateY: shiftOf(key) }] },
            ]}>
            {renderItem(item, {
              index,
              dragging,
              handle: (
                <DragHandle
                  color={handleColor}
                  onStart={() => start(key)}
                  onMove={move}
                  onEnd={end}
                  onStep={delta => step(key, delta)}
                />
              ),
            })}
          </Animated.View>
        );
      })}
    </View>
  );
}

/** As três listrinhas: encostar e arrastar move a linha. */
function DragHandle({
  color,
  onStart,
  onMove,
  onEnd,
  onStep,
}: {
  color: string;
  onStart: () => void;
  onMove: (dy: number) => void;
  onEnd: () => void;
  onStep: (delta: number) => void;
}) {
  // Os gestos usam sempre as funções mais novas (a lista redesenha a cada passo)
  const latest = useRef({ onStart, onMove, onEnd });
  latest.current = { onStart, onMove, onEnd };
  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // A página não "rouba" o gesto no meio do arrasto
        onPanResponderTerminationRequest: () => false,
        onShouldBlockNativeResponder: () => true,
        onPanResponderGrant: () => latest.current.onStart(),
        onPanResponderMove: (_e, g) => latest.current.onMove(g.dy),
        onPanResponderRelease: () => latest.current.onEnd(),
        onPanResponderTerminate: () => latest.current.onEnd(),
      }),
    [],
  );
  return (
    <View
      {...responder.panHandlers}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t('Arrastar para mudar a ordem')}
      accessibilityActions={[{ name: 'increment', label: t('Descer') }, { name: 'decrement', label: t('Subir') }]}
      onAccessibilityAction={e => onStep(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
      hitSlop={8}
      style={{ width: 36, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      {[0, 1, 2].map(i => (
        <View key={i} style={{ width: 18, height: 2.5, borderRadius: 2, marginVertical: 1.75, backgroundColor: color }} />
      ))}
    </View>
  );
}
