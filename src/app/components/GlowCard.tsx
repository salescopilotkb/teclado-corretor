/**
 * Cartão do app (layout novo): fundo sólido em degradê e borda fina com brilho.
 *  - `neutral`: vidro escuro com a borda que nasce coral no canto e vira prata, como o menu do
 *    teclado (os cards comuns e a barra de baixo);
 *  - `coral`: a luz coral entra pela esquerda e escurece até o cinza (o card do teclado);
 *  - `ember`: coral mais fraco, vindo de baixo à esquerda (o card da organização);
 *  - `hero` e `scene`: os cards com peças 3D do Início (Locker; Teams e Produtos), com a luz
 *    coral embaixo da peça.
 *
 * A borda acende em cima (e em coral nos cards coral) e solta um halo leve para fora,
 * desenhado em SVG (igual no Android, no iPhone e na web; a sombra colorida do Android
 * não serve para isso). O conteúdo fica num corpo com os cantos cortados (overflow).
 */
import React, { memo, useState } from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { AccessibilityRole, AccessibilityState, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { brand, useColors } from '../../keyboard/theme';

export type GlowVariant = 'neutral' | 'coral' | 'ember' | 'hero' | 'scene';

/** Quanto o halo passa da borda. */
const HALO = 10;

let seq = 0;

interface Props {
  variant?: GlowVariant;
  radius?: number;
  /** Estilo de fora (tamanho, flex, margem). */
  style?: StyleProp<ViewStyle>;
  /** Estilo do corpo (padding, gap, alinhamento). */
  contentStyle?: StyleProp<ViewStyle>;
  onPress?: () => void;
  testID?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityLabel?: string;
  accessibilityState?: AccessibilityState;
  /** Força do halo, 0–1.5. */
  glow?: number;
  children?: ReactNode;
}

export const GlowCard = memo(
  ({ variant = 'neutral', radius = 20, style, contentStyle, onPress, testID, accessibilityRole, accessibilityLabel, accessibilityState, glow = 1, children }: Props) => {
    const colors = useColors();
    const dark = colors.scheme === 'dark';
    const [id] = useState(() => `gc-${++seq}`);
    const [size, setSize] = useState({ w: 0, h: 0 });

    const fill = FILLS[dark ? 'dark' : 'light'][variant];
    const coralEdge = variant !== 'neutral';

    // Um desenho só por card (halo, fundo em degradê e borda no mesmo SVG): antes eram
    // três, e numa tela com vários cards isso pesava para montar e para rolar
    const pad = glow > 0 ? HALO : 0;
    const body = (pressed: boolean) => (
      <>
        {size.w > 0 && (
          <View pointerEvents="none" style={[styles.halo, { left: -pad, top: -pad, width: size.w + pad * 2, height: size.h + pad * 2 }]}>
            <Svg width={size.w + pad * 2} height={size.h + pad * 2}>
              <Defs>
                {pad > 0 && (
                  <LinearGradient id={`${id}-halo`} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor={coralEdge ? brand.coral : dark ? '#FFFFFF' : '#1B1E26'} stopOpacity={1} />
                    <Stop offset="0.55" stopColor={coralEdge ? brand.coral : dark ? '#FFFFFF' : '#1B1E26'} stopOpacity={coralEdge ? 0.5 : 0.35} />
                    <Stop offset="1" stopColor={coralEdge ? brand.coral : dark ? '#FFFFFF' : '#1B1E26'} stopOpacity={coralEdge ? 0.8 : 0.2} />
                  </LinearGradient>
                )}
                <LinearGradient id={`${id}-fill`} x1={fill.dir[0]} y1={fill.dir[1]} x2={fill.dir[2]} y2={fill.dir[3]}>
                  {fill.stops.map(([o, c, a], i) => (
                    <Stop key={i} offset={o} stopColor={c} stopOpacity={a} />
                  ))}
                </LinearGradient>
                {fill.spot && (
                  <RadialGradient id={`${id}-spot`} cx={fill.spot.cx} cy={fill.spot.cy} rx={String(fill.spot.r)} ry={String(fill.spot.r * 1.6)}>
                    <Stop offset="0" stopColor={brand.coral} stopOpacity={fill.spot.opacity} />
                    <Stop offset="1" stopColor={brand.coral} stopOpacity={0} />
                  </RadialGradient>
                )}
                <LinearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="1">
                  {fill.edge.map(([o, c, a], i) => (
                    <Stop key={i} offset={o} stopColor={c} stopOpacity={a} />
                  ))}
                </LinearGradient>
              </Defs>
              {/* Halo em volta (fora do card) */}
              {pad > 0 &&
                HALO_RINGS.map((ring, i) => (
                  <Rect
                    key={i}
                    x={pad}
                    y={pad}
                    width={size.w}
                    height={size.h}
                    rx={radius}
                    ry={radius}
                    fill="none"
                    stroke={`url(#${id}-halo)`}
                    strokeOpacity={ring.opacity * glow * (coralEdge ? 1 : dark ? 0.45 : 0.25) * (pressed ? 1.4 : 1)}
                    strokeWidth={ring.width}
                  />
                ))}
              {/* Fundo em degradê, do tamanho MEDIDO do card (no Android, o SVG com viewBox e
                  tamanho pelo estilo ficava do tamanho do primeiro desenho) */}
              <Rect x={pad} y={pad} width={size.w} height={size.h} rx={radius} ry={radius} fill={`url(#${id}-fill)`} />
              {fill.spot && <Rect x={pad} y={pad} width={size.w} height={size.h} rx={radius} ry={radius} fill={`url(#${id}-spot)`} />}
              {/* Borda fina: acesa em cima (coral nos cards coral) */}
              <Rect
                x={pad + 0.6}
                y={pad + 0.6}
                width={size.w - 1.2}
                height={size.h - 1.2}
                rx={radius - 0.6}
                ry={radius - 0.6}
                fill="none"
                stroke={`url(#${id}-edge)`}
                strokeWidth={1.2}
              />
            </Svg>
          </View>
        )}
        {/* Antes de medir: a cor do meio do degradê (nada de fundo vazio); depois, o desenho por trás */}
        <View style={[styles.body, { borderRadius: radius }, size.w === 0 && { backgroundColor: fill.stops[Math.floor(fill.stops.length / 2)][1] }, contentStyle]}>
          {children}
        </View>
      </>
    );

    const layout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
      const { width: w, height: h } = e.nativeEvent.layout;
      setSize(s => (s.w === w && s.h === h ? s : { w, h }));
    };

    if (onPress) {
      return (
        <Pressable
          testID={testID}
          accessibilityRole={accessibilityRole ?? 'button'}
          accessibilityLabel={accessibilityLabel}
          accessibilityState={accessibilityState}
          onPress={onPress}
          onLayout={layout}
          style={({ pressed }) => [styles.outer, { borderRadius: radius }, style, pressed && styles.pressed]}>
          {({ pressed }) => body(pressed)}
        </Pressable>
      );
    }
    return (
      <View testID={testID} accessibilityRole={accessibilityRole} accessibilityLabel={accessibilityLabel} onLayout={layout} style={[styles.outer, { borderRadius: radius }, style]}>
        {body(false)}
      </View>
    );
  },
);

/** Anéis do halo: de fora (largo e fraco) para dentro. */
const HALO_RINGS = [
  { width: 18, opacity: 0.05 },
  { width: 10, opacity: 0.09 },
  { width: 4, opacity: 0.16 },
];

type Stops = Array<[string, string, number]>;
interface Fill {
  /** x1, y1, x2, y2 do degradê. */
  dir: [string, string, string, string];
  stops: Stops;
  edge: Stops;
  spot?: { cx: string; cy: string; r: number; opacity: number };
}

/** As cores da borda do MenuCard (teclado), do canto de cima à esquerda para baixo. */
const NEUTRAL_EDGE: Stops = [
  ['0', '#F5B7A3', 0.95],
  ['0.14', '#D9A395', 0.7],
  ['0.32', '#8E8587', 0.5],
  ['0.6', '#76797E', 0.38],
  ['1', '#8A8D93', 0.55],
];

const FILLS: Record<'dark' | 'light', Record<GlowVariant, Fill>> = {
  dark: {
    neutral: {
      dir: ['0', '0', '1', '1'],
      stops: [
        ['0', '#33282A', 1],
        ['0.22', '#232226', 1],
        ['0.6', '#1C1E22', 1],
        ['1', '#1A1B1F', 1],
      ],
      edge: NEUTRAL_EDGE,
    },
    coral: {
      dir: ['0', '0.2', '1', '0.8'],
      stops: [
        ['0', '#8E3D2B', 1],
        ['0.35', '#4F2A23', 1],
        ['0.7', '#24211F', 1],
        ['1', '#1A1B1F', 1],
      ],
      edge: [
        ['0', '#FFB39E', 0.95],
        ['0.45', '#F17860', 0.55],
        ['1', '#F17860', 0.35],
      ],
      spot: { cx: '0.85', cy: '0', r: 0.3, opacity: 0.35 },
    },
    ember: {
      dir: ['0', '1', '1', '0'],
      stops: [
        ['0', '#5A2B21', 1],
        ['0.4', '#2C2320', 1],
        ['1', '#1B1C20', 1],
      ],
      edge: [
        ['0', '#FFFFFF', 0.2],
        ['0.4', '#F17860', 0.35],
        ['1', '#F17860', 0.6],
      ],
      spot: { cx: '0.8', cy: '0.6', r: 0.35, opacity: 0.3 },
    },
    hero: {
      dir: ['0', '0', '1', '1'],
      stops: [
        ['0', '#4A2A23', 1],
        ['0.35', '#231B1C', 1],
        ['0.65', '#141518', 1],
        ['1', '#241A1B', 1],
      ],
      edge: [
        ['0', '#FF9C80', 0.95],
        ['0.5', '#F17860', 0.5],
        ['1', '#FF9C80', 0.85],
      ],
      spot: { cx: '0.8', cy: '0.85', r: 0.42, opacity: 0.38 },
    },
    scene: {
      dir: ['0', '0', '1', '1'],
      stops: [
        ['0', '#252327', 1],
        ['0.55', '#18191D', 1],
        ['1', '#251C1E', 1],
      ],
      edge: [
        ['0', '#FFFFFF', 0.2],
        ['0.45', '#F17860', 0.4],
        ['1', '#FF9C80', 0.6],
      ],
      spot: { cx: '0.55', cy: '0.95', r: 0.5, opacity: 0.32 },
    },
  },
  light: {
    neutral: {
      dir: ['0', '0', '1', '1'],
      stops: [
        ['0', '#FFF1EC', 1],
        ['0.25', '#FFFFFF', 1],
        ['1', '#F6F7F9', 1],
      ],
      edge: [
        ['0', '#F17860', 0.75],
        ['0.16', '#F3A08F', 0.6],
        ['0.4', '#C6CAD2', 0.7],
        ['1', '#C6CAD2', 0.7],
      ],
    },
    coral: {
      dir: ['0', '0.2', '1', '0.8'],
      stops: [
        ['0', '#FFD3C6', 1],
        ['0.5', '#FFF1EC', 1],
        ['1', '#FFFFFF', 1],
      ],
      edge: [
        ['0', '#F17860', 0.8],
        ['1', '#F17860', 0.3],
      ],
    },
    ember: {
      dir: ['0', '1', '1', '0'],
      stops: [
        ['0', '#FFE1D8', 1],
        ['1', '#FFFFFF', 1],
      ],
      edge: [
        ['0', '#F17860', 0.5],
        ['1', '#F17860', 0.3],
      ],
    },
    hero: {
      dir: ['0', '0', '1', '1'],
      stops: [
        ['0', '#FFE3DA', 1],
        ['0.5', '#FFF6F3', 1],
        ['1', '#FFD9CD', 1],
      ],
      edge: [
        ['0', '#F17860', 0.7],
        ['1', '#F17860', 0.45],
      ],
    },
    scene: {
      dir: ['0', '0', '0', '1'],
      stops: [
        ['0', '#FFFFFF', 1],
        ['1', '#FFE6DE', 1],
      ],
      edge: [
        ['0', '#1B1E26', 0.1],
        ['1', '#F17860', 0.5],
      ],
    },
  },
};

const styles = StyleSheet.create({
  outer: {},
  halo: { position: 'absolute' },
  body: { flexGrow: 1, overflow: 'hidden' },
  pressed: { opacity: 0.9, transform: [{ scale: 0.985 }] },
});
