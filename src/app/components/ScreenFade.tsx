/**
 * Entrada das telas do app: a tela nova aparece esmaecendo e subindo um tiquinho, em
 * vez de surgir de uma vez. A animação é nativa (fora do JS): continua lisa mesmo
 * enquanto a tela nova ainda está terminando de se montar.
 *
 * Use com `key` da tela: cada troca monta de novo e a animação roda uma vez.
 */
import React, { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, Platform } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';

/** Tempo da entrada: curto, para a troca parecer imediata. */
const ENTER_MS = 200;
/** Quanto a tela sobe ao entrar. */
const RISE = 10;

export function ScreenFade({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.timing(enter, {
      toValue: 1,
      duration: ENTER_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: Platform.OS !== 'web',
    });
    anim.start();
    return () => anim.stop();
  }, [enter]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: enter,
          transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [RISE, 0] }) }],
        },
      ]}>
      {children}
    </Animated.View>
  );
}
