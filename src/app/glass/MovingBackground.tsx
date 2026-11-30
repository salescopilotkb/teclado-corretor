/**
 * O plano de fundo do app em movimento, LEVE: a imagem do desenho desliza e "respira"
 * devagar, num vai-e-vem sem emenda, e se inclina de leve na direção do dedo (paralaxe) e
 * volta com mola quando o dedo sai.
 *
 * Tudo com o driver nativo do Animated: quem move é o Android/iOS, só deslocando uma
 * imagem já pronta. Nada de JavaScript nem de shader a cada quadro. No modo leve, parado.
 *
 * Tamanho em números (medidos), não em porcentagem negativa: a imagem cobre a tela mais
 * uma sobra pequena (OVERSCAN) para o movimento nunca mostrar a borda, e o "zoom" fica no
 * mínimo (a 1.0.87 ficava ampliada e desconfigurada).
 */
import React, { useEffect, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import { backgroundImageSource } from '../backgrounds';
import type { BackgroundSource } from '../backgrounds';

/** Deslocamento máximo do movimento lento e da paralaxe do toque, em pt. */
const DRIFT_PT = 7;
const PARALLAX_PT = 7;
/** A sobra em cada borda: o suficiente para o movimento somado nunca mostrar a borda. */
export const BACKGROUND_OVERSCAN_PT = DRIFT_PT + PARALLAX_PT + 2;
/** Um vai (ou um volta) do movimento lento, em ms. */
const DRIFT_MS = 14000;

const drift = new Animated.Value(0);
const parallaxX = new Animated.Value(0);
const parallaxY = new Animated.Value(0);
let loop: Animated.CompositeAnimation | null = null;

const spring = (value: Animated.Value, toValue: number) =>
  Animated.spring(value, { toValue, friction: 7, tension: 40, useNativeDriver: true }).start();

/** Toque na tela (pt, na cena): o fundo se inclina um pouco na direção do dedo. */
export const backgroundParallax = {
  toward(x: number, y: number, width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    spring(parallaxX, (x / width - 0.5) * 2 * PARALLAX_PT);
    spring(parallaxY, (y / height - 0.5) * 2 * PARALLAX_PT);
  },
  release() {
    spring(parallaxX, 0);
    spring(parallaxY, 0);
  },
};

export function MovingBackground({ source, still }: { source: BackgroundSource; still?: boolean }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (still) {
      loop?.stop();
      loop = null;
      drift.setValue(0.5);
      return;
    }
    if (loop) return;
    const ease = Easing.inOut(Easing.sin);
    loop = Animated.loop(
      Animated.sequence([
        Animated.timing(drift, { toValue: 1, duration: DRIFT_MS, easing: ease, useNativeDriver: true }),
        Animated.timing(drift, { toValue: 0, duration: DRIFT_MS, easing: ease, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop?.stop();
      loop = null;
    };
  }, [still]);

  const translateX = Animated.add(drift.interpolate({ inputRange: [0, 1], outputRange: [-DRIFT_PT, DRIFT_PT] }), parallaxX);
  const translateY = Animated.add(drift.interpolate({ inputRange: [0, 1], outputRange: [DRIFT_PT * 0.7, -DRIFT_PT * 0.7] }), parallaxY);
  const pad = BACKGROUND_OVERSCAN_PT;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout;
        setSize(s => (s && s.width === width && s.height === height ? s : { width, height }));
      }}>
      {size ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: -pad,
            top: -pad,
            width: size.width + pad * 2,
            height: size.height + pad * 2,
            transform: [{ translateX }, { translateY }],
          }}>
          <Image source={backgroundImageSource(source)} style={styles.fill} resizeMode="cover" fadeDuration={0} />
        </Animated.View>
      ) : (
        <Image source={backgroundImageSource(source)} style={styles.fill} resizeMode="cover" fadeDuration={0} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
});
