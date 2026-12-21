/**
 * Fundo das teclas: degradê de cima para baixo (mais claro em cima), sem borda. O mesmo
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
  borderTop: string;
  borderBottom: string;
}

const DARK: Record<KeyFaceKind, Face> = {
  char: { top: '#454B5A', bottom: '#2F333E', borderTop: 'rgba(255, 255, 255, 0.26)', borderBottom: 'rgba(255, 255, 255, 0.05)' },
  func: { top: '#353A46', bottom: '#24282F', borderTop: 'rgba(255, 255, 255, 0.20)', borderBottom: 'rgba(255, 255, 255, 0.04)' },
  enter: { top: '#FB9378', bottom: '#E2654D', borderTop: 'rgba(255, 214, 202, 0.9)', borderBottom: 'rgba(255, 160, 136, 0.35)' },
};
const DARK_ACTIVE: Record<KeyFaceKind, Face> = {
  char: { top: '#596071', bottom: '#404552', borderTop: 'rgba(255, 255, 255, 0.34)', borderBottom: 'rgba(255, 255, 255, 0.08)' },
  func: { top: '#4A5061', bottom: '#363B48', borderTop: 'rgba(255, 255, 255, 0.28)', borderBottom: 'rgba(255, 255, 255, 0.06)' },
  enter: { top: '#E2654D', bottom: '#C9533D', borderTop: 'rgba(255, 214, 202, 0.7)', borderBottom: 'rgba(255, 160, 136, 0.3)' },
};
const LIGHT: Record<KeyFaceKind, Face> = {
  char: { top: '#FFFFFF', bottom: '#EDEFF3', borderTop: 'rgba(255, 255, 255, 1)', borderBottom: 'rgba(27, 30, 38, 0.16)' },
  func: { top: '#E1E4EA', bottom: '#CDD1D9', borderTop: 'rgba(255, 255, 255, 0.85)', borderBottom: 'rgba(27, 30, 38, 0.16)' },
  enter: DARK.enter,
};
const LIGHT_ACTIVE: Record<KeyFaceKind, Face> = {
  char: { top: '#E6E9EE', bottom: '#D5D9E0', borderTop: 'rgba(255, 255, 255, 0.9)', borderBottom: 'rgba(27, 30, 38, 0.2)' },
  func: { top: '#CDD1D9', bottom: '#BCC1CB', borderTop: 'rgba(255, 255, 255, 0.7)', borderBottom: 'rgba(27, 30, 38, 0.2)' },
  enter: DARK_ACTIVE.enter,
};

/** Cor lisa da tecla apertada (o meio do degradê dela): aparece e some a cada toque. */
const PRESSED: Record<'dark' | 'light', Record<KeyFaceKind, string>> = {
  dark: { char: '#4D5362', func: '#404654', enter: '#D65C45' },
  light: { char: '#DEE1E7', func: '#C5C9D2', enter: '#D65C45' },
};
export const pressedColor = (kind: KeyFaceKind | 'space', dark: boolean): string =>
  PRESSED[dark ? 'dark' : 'light'][kind === 'space' ? 'char' : kind];

/**
 * As cores do degradê de cada tecla (normal e ativa: "char", "char.active"...) e a cor da
 * apertada, para as teclas nativas do iPhone (teclado novo, teste) ficarem iguais a estas.
 */
export function keyFaceColors(dark: boolean) {
  const normal = dark ? DARK : LIGHT;
  const active = dark ? DARK_ACTIVE : LIGHT_ACTIVE;
  const faces: Record<string, { top: string; bottom: string }> = {};
  for (const kind of ['char', 'func', 'enter'] as const) {
    faces[kind] = { top: normal[kind].top, bottom: normal[kind].bottom };
    faces[`${kind}.active`] = { top: active[kind].top, bottom: active[kind].bottom };
  }
  return { faces, pressed: { ...PRESSED[dark ? 'dark' : 'light'] } };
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
