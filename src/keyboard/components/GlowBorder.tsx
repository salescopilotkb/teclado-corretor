/**
 * Borda do menu do teclado: um filete fino em volta da pílula, com o laranja FIXO num
 * ponto (no alto, à esquerda, perto do K) que vai sumindo em degradê suave até o cinza
 * no resto do contorno. Nada gira: é um desenho parado, então não pesa no teclado
 * (antes o brilho corria pela borda a cada quadro e redesenhava o SVG o tempo todo).
 *
 * O degradê é UM só traço com um degradê radial (nada de camadas de laranja empilhadas):
 * a cor muda aos poucos, sem degraus.
 *
 * Sem fundo: dentro da borda fica o que está atrás (o vidro do teclado).
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { brand, useColors } from '../theme';

interface Props {
  /** Tamanho da área toda (a borda fica dentro, afastada por `inset`). */
  width: number;
  height: number;
  insetX: number;
  insetY: number;
  /** Altura da pílula (os cantos são meia altura). */
  pillHeight: number;
  /** Mantido por compatibilidade: a borda agora é sempre parada. */
  still?: boolean;
  /** Força o cinza do tema escuro (a prévia do app, sempre grafite). */
  dark?: boolean;
}

let gradientSeq = 0;

export const GlowBorder = memo(({ width, height, insetX, insetY, pillHeight, dark: forceDark }: Props) => {
  const colors = useColors();
  const dark = forceDark ?? colors.scheme === 'dark';
  const [id] = React.useState(() => `kc-menu-border-${++gradientSeq}`);

  const w = width - insetX * 2;
  const h = pillHeight;
  if (w <= h || width <= 0) return null;
  const r = h / 2;
  const rect = { x: insetX, y: insetY, width: w, height: h, rx: r, ry: r };
  // O cinza do filete (cor e opacidade separadas: o degradê do SVG não lê rgba)
  const gray = dark ? '#FFFFFF' : '#1B1E26';
  const grayOpacity = 0.18;
  // O ponto aceso: no alto, sobre o começo da pílula (onde fica o K)
  const cx = insetX + r * 1.6;
  const cy = insetY;
  // Até onde o laranja chega antes de virar cinza (uma boa parte da largura, bem suave)
  const reach = Math.max(w * 0.55, h * 3);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} fx={cx} fy={cy} rx={reach} ry={reach}>
            <Stop offset="0" stopColor={brand.coral} stopOpacity={1} />
            <Stop offset="0.18" stopColor={brand.coral} stopOpacity={0.85} />
            <Stop offset="0.45" stopColor={brand.coral} stopOpacity={0.4} />
            <Stop offset="1" stopColor={gray} stopOpacity={grayOpacity} />
          </RadialGradient>
        </Defs>
        {/* Longe do ponto aceso o degradê fica no cinza do fim (o resto do contorno) */}
        <Rect {...rect} fill="none" stroke={`url(#${id})`} strokeWidth={1.5} />
      </Svg>
    </View>
  );
});
