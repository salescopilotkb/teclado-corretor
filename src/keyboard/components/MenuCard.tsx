/**
 * Fundo do menu do teclado: um cartão só, de vidro escuro, com a borda fina que nasce
 * coral no K e vira prata à direita. Fica atrás dos botões (absoluto, sem toque) e é
 * parado: um desenho só, sem animação (a memória do teclado do iPhone é curta).
 */
import React, { memo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/** Cor dos ícones do menu, da setinha e do retorno: o coral claro do desenho. */
export const MENU_ICON_DARK = '#FA9A84';
/** No claro, um coral mais fechado: o do escuro sumiria no branco. */
export const MENU_ICON_LIGHT = '#DB5B42';

type Stops = [offset: number, color: string][];

const FILL: Record<'dark' | 'light', Stops> = {
  dark: [[0, '#3D2C28'], [0.12, '#241F1F'], [0.32, '#1D1D20'], [1, '#1C1E22']],
  light: [[0, '#FFE6DE'], [0.12, '#FFF6F3'], [0.32, '#FFFFFF'], [1, '#FFFFFF']],
};
const EDGE: Record<'dark' | 'light', Stops> = {
  dark: [[0, '#F5B7A3'], [0.12, '#E5AF9F'], [0.22, '#B48F87'], [0.4, '#808085'], [1, '#76797E']],
  light: [[0, '#F17860'], [0.12, '#F3A08F'], [0.3, '#DCCAC8'], [1, '#C6CAD2']],
};

/** Traços do brilho, do largo ao fino: somados, esmaecem para dentro sem degrau. */
const GLOW = [24, 21, 18, 15, 12, 9, 6, 3];

const stops = (list: Stops) => list.map(([offset, color]) => <Stop key={offset} offset={offset} stopColor={color} />);

export const MenuCard = memo(({ dark, radius }: { dark: boolean; radius: number }) => {
  // Um id por desenho (na web os ids são da página inteira)
  const id = `menu-${dark ? 'd' : 'l'}`;
  // Largura nova (celular girado): desenha de novo; o SVG em "100%" guardava a primeira
  const [width, setWidth] = useState(0);
  const box = { x: 0, y: 0, width: '100%', height: '100%', rx: radius, ry: radius } as const;
  return (
    <View
      pointerEvents="none"
      onLayout={e => setWidth(Math.round(e.nativeEvent.layout.width))}
      style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg key={width} width="100%" height="100%">
        <Defs>
          <LinearGradient id={`${id}-fill`} x1="0" y1="0" x2="1" y2="0">
            {stops(FILL[dark ? 'dark' : 'light'])}
          </LinearGradient>
          <LinearGradient id={`${id}-edge`} x1="0" y1="0" x2="1" y2="0">
            {stops(EDGE[dark ? 'dark' : 'light'])}
          </LinearGradient>
          <LinearGradient id={`${id}-glow`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset={0} stopColor="#F17860" stopOpacity={dark ? 0.035 : 0.025} />
            <Stop offset={0.35} stopColor="#F17860" stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect {...box} fill={`url(#${id}-fill)`} />
        {/* Brilho coral por dentro da borda; metade de cada traço fica fora e é cortada */}
        {GLOW.map(w => (
          <Rect key={w} {...box} fill="none" stroke={`url(#${id}-glow)`} strokeWidth={w} />
        ))}
        <Rect {...box} fill="none" stroke={`url(#${id}-edge)`} strokeWidth={1.6} />
      </Svg>
    </View>
  );
});
