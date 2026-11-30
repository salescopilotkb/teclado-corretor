/**
 * Setinha no topo do teclado: esconde o menu (Arquivos, Produtos, Atalhos...) e deixa
 * só as letras, para o teclado ocupar menos a tela (em apps como o Instagram, o teclado
 * grande cobria a caixa da mensagem). Tocar de novo mostra o menu.
 *
 * Um "V" esticado e fino, sem fundo: aponta para baixo com o menu à vista (esconder) e
 * para cima com ele escondido (mostrar).
 */
import React, { memo } from 'react';
import { Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from '../../i18n';
import { makeStyles, useColors } from '../theme';

/** Altura da faixa da setinha (o teclado cresce isso; ver setTopAdjust). */
export const MENU_TOGGLE_HEIGHT = 16;

export const MenuToggle = memo(({ hidden, onPress }: { hidden: boolean; onPress: () => void }) => {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      testID="menu-toggle"
      accessibilityRole="button"
      accessibilityLabel={hidden ? t('Mostrar o menu do teclado') : t('Esconder o menu do teclado')}
      hitSlop={{ top: 6, bottom: 6, left: 40, right: 40 }}
      onPress={onPress}
      style={({ pressed }) => [styles.strip, pressed && styles.pressed]}>
      <Svg width={34} height={8} viewBox="0 0 34 8">
        <Path
          d={hidden ? 'M2 6.5 L17 1.5 L32 6.5' : 'M2 1.5 L17 6.5 L32 1.5'}
          stroke={colors.textMuted}
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </Svg>
    </Pressable>
  );
});

const useStyles = makeStyles(() => ({
  strip: {
    height: MENU_TOGGLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: 24,
  },
  pressed: { opacity: 0.5 },
}));
