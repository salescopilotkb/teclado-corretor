/**
 * Setinha no topo do teclado: esconde o menu (Arquivos, Produtos, Atalhos...) e deixa
 * só as letras, para o teclado ocupar menos a tela (em apps como o Instagram, o teclado
 * grande cobria a caixa da mensagem). Tocar de novo mostra o menu.
 *
 * Um "V" pequeno, esticado e fino, sem fundo. Ao tocar ele gira suavemente: aponta para
 * baixo com o menu à vista (esconder) e para cima com ele escondido (mostrar). O menu
 * recolhe e expande no mesmo tempo (MENU_ANIMATION_MS, igual ao da altura no Android).
 */
import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from '../../i18n';
import { makeStyles, useColors } from '../theme';

/** Altura da faixa da setinha (o teclado cresce isso; ver setTopAdjust). */
export const MENU_TOGGLE_HEIGHT = 11;
/** Tempo de recolher/expandir o menu (o mesmo do Android: HEIGHT_ANIMATION_MS). */
export const MENU_ANIMATION_MS = 240;
/** A mesma curva do Android (PathInterpolator 0.2, 0, 0, 1): começa rápido e assenta. */
export const MENU_EASING = Easing.bezier(0.2, 0, 0, 1);

export const MenuToggle = memo(({ hidden, onPress }: { hidden: boolean; onPress: () => void }) => {
  const colors = useColors();
  const styles = useStyles();
  const turn = useRef(new Animated.Value(hidden ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: hidden ? 1 : 0, duration: MENU_ANIMATION_MS, easing: MENU_EASING, useNativeDriver: true }).start();
  }, [hidden, turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  return (
    <Pressable
      testID="menu-toggle"
      accessibilityRole="button"
      accessibilityLabel={hidden ? t('Mostrar o menu do teclado') : t('Esconder o menu do teclado')}
      hitSlop={{ top: 8, bottom: 8, left: 36, right: 36 }}
      onPress={onPress}
      style={({ pressed }) => [styles.strip, pressed && styles.pressed]}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={22} height={5} viewBox="0 0 22 5">
          <Path d="M1.5 1 L11 4 L20.5 1" stroke={colors.textMuted} strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
});

const useStyles = makeStyles(() => ({
  strip: {
    height: MENU_TOGGLE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    paddingHorizontal: 16,
  },
  pressed: { opacity: 0.5 },
}));
