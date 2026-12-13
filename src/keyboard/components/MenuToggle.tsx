/**
 * Setinha do menu do teclado: fica ANTES do logotipo KEYCON, na mesma linha dos outros
 * botões e do mesmo tamanho deles (antes era uma faixa fina em cima do menu, colada no
 * idioma, e era fácil tocar no idioma sem querer). Recolhe as abas (Locker, Produtos,
 * Atalhos...) para o teclado ocupar menos a tela; tocar de novo mostra as abas.
 *
 * Um "V" esticado e fino. Ao tocar ele gira suavemente: aponta para baixo com as abas à
 * vista (recolher) e para cima com elas recolhidas (mostrar). As abas recolhem e expandem
 * no mesmo tempo (MENU_ANIMATION_MS, igual ao da altura no Android).
 */
import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from '../../i18n';
import { makeStyles, radius, useColors } from '../theme';

/** Tempo de recolher/expandir as abas (o mesmo do Android: HEIGHT_ANIMATION_MS). */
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
      accessibilityState={{ expanded: !hidden }}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={22} height={8} viewBox="0 0 22 8">
          <Path d="M2 1.5 L11 6.5 L20 1.5" stroke={colors.textMuted} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
});

const useStyles = makeStyles(() => ({
  // Mesmo tamanho dos botões da linha (idioma, Traduzir, Teclado: 44 x 30)
  button: {
    width: 44,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
  },
  pressed: { opacity: 0.5 },
}));
