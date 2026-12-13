/**
 * Borda do menu do teclado, sutil como a da janela do KEYCON: um filete cinza fino em
 * volta da pílula e dois trechos laranja (um de cada lado) que correm devagar pelo
 * contorno, sempre na mesma velocidade. O laranja vem em degradê (forte no meio, sumindo
 * nas pontas), na mesma espessura do filete, sem halo.
 *
 * Sem fundo: dentro da borda fica o que está atrás (o vidro do teclado).
 * O brilho corre com traços (stroke-dasharray) que andam pelo contorno: o mesmo caminho
 * da borda, então o laranja nunca sai dela.
 */
import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import { brand, useColors } from '../theme';

const AnimatedRect = Animated.createAnimatedComponent(Rect);

/** Uma volta inteira. */
const LAP_MS = 9000;

interface Layer {
  /** Comprimento do trecho laranja. */
  length: number;
  width: number;
  opacity: number;
}

/** O trecho laranja em degradê: camadas do mesmo filete, da ponta fraca ao meio forte. */
const LAYERS: Layer[] = [
  { length: 200, width: 1.5, opacity: 0.25 },
  { length: 130, width: 1.5, opacity: 0.45 },
  { length: 70, width: 1.5, opacity: 0.8 },
];

interface Props {
  /** Tamanho da área toda (a borda fica dentro, afastada por `inset`). */
  width: number;
  height: number;
  insetX: number;
  insetY: number;
  /** Altura da pílula (os cantos são meia altura). */
  pillHeight: number;
  /** Sem animação (celular fraco, economia de bateria ou menu recolhido): fica parado. */
  still?: boolean;
}

export const GlowBorder = memo(({ width, height, insetX, insetY, pillHeight, still = false }: Props) => {
  const colors = useColors();
  const dark = colors.scheme === 'dark';
  const run = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(Animated.timing(run, { toValue: 1, duration: LAP_MS, easing: Easing.linear, useNativeDriver: false }));
    loop.start();
    return () => loop.stop();
  }, [run, still]);

  const w = width - insetX * 2;
  const h = pillHeight;
  if (w <= h || width <= 0) return null;
  const r = h / 2;
  // Comprimento do contorno (retas + as duas meias-voltas)
  const perimeter = 2 * (w - 2 * r) + 2 * Math.PI * r;
  const rect = { x: insetX, y: insetY, width: w, height: h, rx: r, ry: r };
  const line = dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(27, 30, 38, 0.16)';
  // Dois trechos, um de cada lado do contorno (como o degradê girando da janela)
  const half = perimeter / 2;

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Rect {...rect} fill="none" stroke={line} strokeWidth={1.5} />
        {LAYERS.map((layer, i) => {
          // O meio do trecho anda pelo contorno todo numa volta
          const offset = still
            ? layer.length / 2 - perimeter * 0.12
            : run.interpolate({ inputRange: [0, 1], outputRange: [layer.length / 2, layer.length / 2 - perimeter] });
          const gap = Math.max(1, half - layer.length);
          return (
            <AnimatedRect
              key={i}
              {...rect}
              fill="none"
              stroke={brand.coral}
              strokeOpacity={layer.opacity}
              strokeWidth={layer.width}
              strokeLinecap="round"
              strokeDasharray={[layer.length, gap, layer.length, gap]}
              strokeDashoffset={offset as unknown as number}
            />
          );
        })}
      </Svg>
    </View>
  );
});
