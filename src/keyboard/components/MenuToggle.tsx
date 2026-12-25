/**
 * Setinha do menu do teclado: coral, num círculo discreto, na ponta direita da linha do corretor
 * (sugestões). Recolhe o menu (Locker, Produtos, Atalhos...) para o teclado ocupar menos
 * a tela; tocar de novo mostra o menu.
 *
 * A seta aponta para baixo com o menu à vista (recolher) e para cima com ele recolhido
 * (mostrar), girando suavemente. O menu recolhe e expande no mesmo tempo
 * (MENU_ANIMATION_MS); a altura do teclado muda de uma vez, sem deslizar.
 */
import React, { createContext, memo, useContext, useEffect, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { t } from '../../i18n';
import { makeStyles } from '../theme';
import { MENU_ICON_DARK, MENU_ICON_LIGHT } from './MenuCard';

/** Tempo do menu deslizando e aparecendo (animação nativa). */
export const MENU_ANIMATION_MS = 260;
/**
 * Recolhendo: o menu esmaece neste tempo e só então o teclado encolhe, de uma vez
 * (a altura do teclado não desliza: deslizar refazia o teclado e a conversa a cada quadro).
 */
export const MENU_FADE_MS = 170;
/** A mesma curva do Android (PathInterpolator 0.4, 0, 0.2, 1): sai e chega devagar, sem tranco. */
export const MENU_EASING = Easing.bezier(0.4, 0, 0.2, 1);
/** Tamanho da área da setinha. */
export const MENU_TOGGLE_SIZE = 30;

/** A setinha do menu, para a linha do corretor (o teclado recolhe e mostra o menu). */
export interface MenuToggleState {
  hidden: boolean;
  toggle: () => void;
}
export const MenuToggleContext = createContext<MenuToggleState | null>(null);
export const useMenuToggle = () => useContext(MenuToggleContext);

export const MenuToggle = memo(({ hidden, onPress }: { hidden: boolean; onPress: () => void }) => {
  const styles = useStyles();
  const turn = useRef(new Animated.Value(hidden ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(turn, { toValue: hidden ? 1 : 0, duration: MENU_ANIMATION_MS, easing: MENU_EASING, useNativeDriver: true }).start();
  }, [hidden, turn]);
  // Menu à vista: aponta para baixo (recolher); recolhido: para cima (mostrar)
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '0deg'] });
  return (
    <Pressable
      testID="menu-toggle"
      accessibilityRole="button"
      accessibilityLabel={hidden ? t('Mostrar o menu do teclado') : t('Esconder o menu do teclado')}
      accessibilityState={{ expanded: !hidden }}
      hitSlop={8}
      onPress={onPress}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Animated.View style={{ transform: [{ rotate }] }}>
        <Svg width={15} height={9.4} viewBox="0 0 16 10">
          <Path d="M2 8 L8 2.5 L14 8" stroke={styles.arrow.color} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </Svg>
      </Animated.View>
    </Pressable>
  );
});

const useStyles = makeStyles(colors => ({
  button: {
    width: MENU_TOGGLE_SIZE,
    height: MENU_TOGGLE_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: MENU_TOGGLE_SIZE / 2,
    borderWidth: 1,
    backgroundColor: colors.scheme === 'dark' ? '#322B2B' : '#FFEDE8',
    borderColor: colors.scheme === 'dark' ? '#514848' : '#F3C6BB',
  },
  arrow: { color: colors.scheme === 'dark' ? MENU_ICON_DARK : MENU_ICON_LIGHT },
  pressed: { opacity: 0.75, transform: [{ scale: 0.94 }] },
}));
