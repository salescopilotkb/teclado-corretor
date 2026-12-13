/**
 * Fundo das teclas: degradê de cima para baixo (mais claro em cima) e uma borda fina,
 * também em degradê (clara em cima, quase sumindo embaixo). O mesmo desenho em todas as
 * teclas: letras, as de função (shift, apagar, ?123), o espaço e o enter (coral).
 *
 * Fica atrás do conteúdo da tecla (absoluto, sem toque). A borda é o traço de 2 do
 * retângulo cortado pela borda do desenho: sobra 1 dp por dentro, fino e nítido.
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
          <LinearGradient id={`${id}-line`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset={0} stopColor={face.borderTop} />
            <Stop offset={0.55} stopColor={face.borderBottom} />
            <Stop offset={1} stopColor={face.borderBottom} />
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
          stroke={`url(#${id}-line)`}
          strokeWidth={2}
        />
      </Svg>
    </View>
  );
});
