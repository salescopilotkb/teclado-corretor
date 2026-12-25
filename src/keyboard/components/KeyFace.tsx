/**
 * Fundo das teclas, sem borda: grafite fosco no escuro, degradê leve no claro. O mesmo
 * desenho em todas as teclas: letras, as de função (shift, apagar, ?123), o espaço e o
 * enter (coral). Fica atrás do conteúdo da tecla (absoluto, sem toque).
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from '../theme';

export type KeyFaceKind = 'char' | 'func' | 'enter';

interface Face {
  top: string;
  bottom: string;
}

/** Escuro: grafite fosco, liso; o retorno é coral. */
const matte = (color: string): Face => ({ top: color, bottom: color });
const DARK: Record<KeyFaceKind, Face> = { char: matte('#3B3C40'), func: matte('#2B2C30'), enter: matte('#F17860') };
const DARK_ACTIVE: Record<KeyFaceKind, Face> = { char: matte('#54565B'), func: matte('#44464B'), enter: matte('#D65C45') };
const LIGHT: Record<KeyFaceKind, Face> = {
  char: { top: '#FFFFFF', bottom: '#EDEFF3' },
  func: { top: '#E1E4EA', bottom: '#CDD1D9' },
  enter: DARK.enter,
};
const LIGHT_ACTIVE: Record<KeyFaceKind, Face> = {
  char: { top: '#E6E9EE', bottom: '#D5D9E0' },
  func: { top: '#CDD1D9', bottom: '#BCC1CB' },
  enter: DARK_ACTIVE.enter,
};

/** Cor lisa da tecla apertada (o meio do degradê dela): aparece e some a cada toque. */
const PRESSED: Record<'dark' | 'light', Record<KeyFaceKind, string>> = {
  dark: { char: '#54565B', func: '#44464B', enter: '#D65C45' },
  light: { char: '#DEE1E7', func: '#C5C9D2', enter: '#D65C45' },
};
export const pressedColor = (kind: KeyFaceKind | 'space', dark: boolean): string =>
  PRESSED[dark ? 'dark' : 'light'][kind === 'space' ? 'char' : kind];

/** Teclas do iPhone: lisas e da cor medida no teclado da Apple (claro e escuro); só o retorno é coral. */
export function iphoneKeyColors(dark: boolean) {
  const flat = (color: string) => ({ top: color, bottom: color });
  const key = dark ? '#444444' : '#FFFFFF';
  const faces: Record<string, { top: string; bottom: string }> = {};
  for (const kind of ['char', 'func', 'enter']) {
    faces[kind] = flat(key);
    faces[`${kind}.active`] = flat(key);
  }
  faces.enter = flat('#F17860');
  faces['enter.active'] = flat('#D65C45');
  const pressed = dark ? '#5E5E5E' : '#C9CBD2';
  // A letra apertada fica da cor do balão: tecla e balão são uma peça só
  return { faces, pressed: { char: dark ? '#6B6B6B' : '#FFFFFF', func: pressed, enter: '#D65C45', space: pressed } };
}

export const KeyFace = memo(({ kind, active = false, radius }: { kind: KeyFaceKind; active?: boolean; radius: number }) => {
  const colors = useColors();
  const dark = colors.scheme === 'dark';
  const face = (dark ? (active ? DARK_ACTIVE : DARK) : active ? LIGHT_ACTIVE : LIGHT)[kind];
  // Um id por desenho (na web os ids são da página inteira)
  const id = `kf-${dark ? 'd' : 'l'}-${kind}-${active ? 'a' : 'n'}`;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={face.top} />
            <Stop offset={1} stopColor={face.bottom} />
          </LinearGradient>
        </Defs>
        <Rect
          x={0}
          y={0}
          width="100%"
          height="100%"
          rx={radius}
          ry={radius}
          fill={`url(#${id}-fill)`}
        />
      </Svg>
    </View>
  );
});
