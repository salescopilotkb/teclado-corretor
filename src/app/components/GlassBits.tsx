/**
 * Peças pequenas do visual de vidro do app, iguais às do teclado novo: o quadradinho com o
 * ícone coral, a seta de voltar num círculo e a borda fina dos campos. São Views simples
 * (sem SVG): aparecem muitas vezes na mesma tela e não podem pesar na rolagem.
 */
import React, { memo } from 'react';
import { View } from 'react-native';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { MENU_ICON_DARK, MENU_ICON_LIGHT } from '../../keyboard/components/MenuCard';
import { glassBorder, makeStyles, useColors } from '../../keyboard/theme';
import type { Palette } from '../../keyboard/theme';

/** Coral dos ícones: o mesmo do menu do teclado. */
export const iconCoral = (colors: Palette) => (colors.scheme === 'dark' ? MENU_ICON_DARK : MENU_ICON_LIGHT);

/** Campo de texto, caixa ou botão neutro: vidro com a borda fina. */
export const glassField = (colors: Palette) =>
  colors.scheme === 'dark'
    ? { backgroundColor: colors.surfaceAlt, ...glassBorder(colors) }
    : // No claro o brilho branco de cima sumia no fundo: branco com o contorno inteiro
      { backgroundColor: 'rgba(255, 255, 255, 0.75)', borderWidth: 1, borderColor: '#D3D7DE', borderTopColor: '#D3D7DE' };

/** Item escolhido (chip, aba): coral suave com a borda coral inteira. */
export const glassSelected = (colors: Palette) => ({
  backgroundColor: colors.primarySoft,
  borderWidth: 1,
  borderColor: colors.primary,
  borderTopColor: colors.primary,
});

/** Quadradinho de vidro com o ícone coral (linhas de menu e listas). */
export const IconTile = memo(({ name, size = 40, color }: { name: IconName; size?: number; color?: string }) => {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.tile, { width: size, height: size, borderRadius: Math.round(size * 0.3) }]}>
      <Icon name={name} size={Math.round(size * 0.5)} color={color ?? iconCoral(colors)} />
    </View>
  );
});

/** Seta de voltar num círculo, como a setinha do menu do teclado. */
export const BackCircle = memo(() => {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.back}>
      <Icon name="voltar" size={18} color={iconCoral(colors)} strokeWidth={2.2} />
    </View>
  );
});

const useStyles = makeStyles(colors => {
  const dark = colors.scheme === 'dark';
  return {
    tile: {
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: dark ? 'rgba(241, 120, 96, 0.12)' : '#FFF1ED',
      borderWidth: 1,
      borderColor: dark ? 'rgba(250, 154, 132, 0.26)' : '#F6CFC5',
    },
    back: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: dark ? '#322B2B' : '#FFEDE8',
      borderWidth: 1,
      borderColor: dark ? '#514848' : '#F3C6BB',
    },
  };
});
