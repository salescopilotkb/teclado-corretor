/**
 * O plano de fundo escolhido (Ajustes › Aparência), atrás da tela inteira. Usado nas
 * telas fora da cena de vidro (login, ativação do teclado); a cena (GlassScene) desenha
 * o mesmo fundo atrás das telas principais.
 */
import React from 'react';
import { Image, StyleSheet } from 'react-native';
import { useColors } from '../../keyboard/theme';
import { backgroundImageSource, useBackground } from '../backgrounds';

export function AppBackdrop() {
  const colors = useColors();
  const { source } = useBackground(colors.scheme);
  return <Image source={backgroundImageSource(source)} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />;
}
