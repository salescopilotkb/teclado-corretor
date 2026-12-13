/**
 * Fundo do app (layout novo): cinza escuro chapado, sem imagem e sem vidro (no tema
 * claro, um cinza bem claro). Os cards (GlowCard) é que têm degradê e brilho.
 *  - AppBackdrop: o fundo atrás da tela inteira (login, ativação do teclado);
 *  - FlatScene: a tela principal, com o fundo e a barra de baixo (`overlay`) por cima.
 */
import React from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { useColors } from '../../keyboard/theme';

/** A cor do fundo do app. */
export function useAppBackground(): string {
  return useColors().scheme === 'dark' ? '#111215' : '#EEF0F3';
}

export function AppBackdrop() {
  const bg = useAppBackground();
  return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: bg }]} />;
}

export function FlatScene({ style, children, overlay }: { style?: StyleProp<ViewStyle>; children: ReactNode; overlay?: ReactNode }) {
  const bg = useAppBackground();
  return (
    <View style={[style, { backgroundColor: bg }]}>
      {children}
      {overlay ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {overlay}
        </View>
      ) : null}
    </View>
  );
}
