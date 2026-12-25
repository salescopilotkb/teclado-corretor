/**
 * Fundo das teclas: vidro grafite no escuro e branco no claro, com degradê leve e borda
 * fina mais acesa em cima. O mesmo desenho em todas: letras, as de função (shift, apagar,
 * ?123), o espaço e o retorno (vidro com um toque de coral; a seta é que é coral).
 * Fica atrás do conteúdo da tecla (absoluto, sem toque).
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from '../theme';
import { MENU_ICON_DARK, MENU_ICON_LIGHT } from './MenuCard';

export type KeyFaceKind = 'char' | 'func' | 'enter';

interface Face {
  top: string;
  bottom: string;
  /** Borda fina, de cima e de baixo. */
  edgeTop: string;
  edgeBottom: string;
}

const face = (top: string, bottom: string, edgeTop: string, edgeBottom: string): Face => ({ top, bottom, edgeTop, edgeBottom });

const DARK: Record<KeyFaceKind, Face> = {
  char: face('#404145', '#2D2F32', '#75777B', '#54565A'),
  func: face('#3C3E42', '#27292C', '#75777B', '#54565A'),
  enter: face('#483C3E', '#2F2A2C', '#A98D88', '#75605D'),
};
const DARK_ACTIVE: Record<KeyFaceKind, Face> = {
  char: face('#54565B', '#424448', '#8A8C91', '#66686C'),
  func: face('#4C4E53', '#383A3E', '#8A8C91', '#66686C'),
  enter: DARK.enter,
};
const LIGHT: Record<KeyFaceKind, Face> = {
  char: face('#FFFFFF', '#F6F7F9', '#FFFFFF', '#C9CCD4'),
  func: face('#F0F1F4', '#E2E4E9', '#FFFFFF', '#C1C5CE'),
  enter: face('#FFF0EB', '#FFDDD3', '#FFFFFF', '#EFA897'),
};
const LIGHT_ACTIVE: Record<KeyFaceKind, Face> = {
  char: face('#E6E9EE', '#D5D9E0', '#FFFFFF', '#C1C5CE'),
  func: face('#FFFFFF', '#F6F7F9', '#FFFFFF', '#C1C5CE'),
  enter: LIGHT.enter,
};

/** Cor lisa da tecla apertada: aparece e some a cada toque. */
const PRESSED: Record<'dark' | 'light', Record<KeyFaceKind, string>> = {
  dark: { char: '#5B5D62', func: '#4F5156', enter: '#6B4A45' },
  light: { char: '#DEE1E7', func: '#C5C9D2', enter: '#F9BFB0' },
};
export const pressedColor = (kind: KeyFaceKind | 'space', dark: boolean): string =>
  PRESSED[dark ? 'dark' : 'light'][kind === 'space' ? 'char' : kind];

/** A seta do retorno. */
export const enterIconColor = (dark: boolean): string => (dark ? MENU_ICON_DARK : MENU_ICON_LIGHT);

/** As mesmas teclas, para o teclado nativo do iPhone (ios/.../KeyconKeysView.swift). */
export function iphoneKeyColors(dark: boolean) {
  const base = dark ? DARK : LIGHT;
  const active = dark ? DARK_ACTIVE : LIGHT_ACTIVE;
  const faces: Record<string, Face> = {};
  for (const kind of ['char', 'func', 'enter'] as const) {
    faces[kind] = base[kind];
    faces[`${kind}.active`] = active[kind];
  }
  const pressed = PRESSED[dark ? 'dark' : 'light'];
  // A letra apertada fica da cor do balão: tecla e balão são uma peça só
  const popup = dark ? pressed.char : '#FFFFFF';
  return { faces, popup, pressed: { char: popup, func: pressed.func, enter: pressed.enter, space: pressed.char } };
}

export const KeyFace = memo(({ kind, active = false, radius }: { kind: KeyFaceKind; active?: boolean; radius: number }) => {
  const colors = useColors();
  const dark = colors.scheme === 'dark';
  const look = (dark ? (active ? DARK_ACTIVE : DARK) : active ? LIGHT_ACTIVE : LIGHT)[kind];
  // Um id por desenho (na web os ids são da página inteira)
  const id = `kf-${dark ? 'd' : 'l'}-${kind}-${active ? 'a' : 'n'}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={look.top} />
            <Stop offset={1} stopColor={look.bottom} />
          </LinearGradient>
          <LinearGradient id={`${id}-edge`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={look.edgeTop} />
            <Stop offset={1} stopColor={look.edgeBottom} />
          </LinearGradient>
        </Defs>
        {/* Metade do traço fica fora da tecla e é cortada: sobra uma borda de 0,7 */}
        <Rect
          x={0}
          y={0}
          width="100%"
          height="100%"
          rx={radius}
          ry={radius}
          fill={`url(#${id}-fill)`}
          stroke={`url(#${id}-edge)`}
          strokeWidth={1.4}
        />
      </Svg>
    </View>
  );
});
