/**
 * O plano de fundo do app em movimento, LEVE: a imagem do desenho (um pouco maior que a
 * tela) desliza e "respira" devagar, num vai-e-vem sem emenda, e se inclina de leve na
 * direção do dedo (paralaxe) e volta com mola quando o dedo sai.
 *
 * Tudo com o driver nativo do Animated: quem move é o Android/iOS, só deslocando uma
 * imagem já pronta. Nada de JavaScript nem de shader a cada quadro (a 1.0.85/1.0.86
 * desenhavam o fundo num shader e o app parava de responder). No modo leve, fica parado.
 */
import React, { useEffect } from 'react';
import { Animated, Easing, Image, StyleSheet } from 'react-native';
import { backgroundImageSource } from '../backgrounds';
import type { BackgroundSource } from '../backgrounds';

/** Quanto a imagem passa da tela em cada borda (a sobra para deslizar), em fração. */
export const BACKGROUND_OVERSCAN = 0.06;
/** Um vai (ou um volta) do movimento lento, em ms. */
const DRIFT_MS = 16000;
/** Deslocamento máximo do movimento lento e da paralaxe do toque, em pt. */
const DRIFT_PT = 12;
const PARALLAX_PT = 10;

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
  useEffect(() => {
    if (still) {
      loop?.stop();
      loop = null;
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
  const translateY = Animated.add(drift.interpolate({ inputRange: [0, 1], outputRange: [DRIFT_PT * 0.6, -DRIFT_PT * 0.6] }), parallaxY);
  const scale = drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.025] });
  return (
    <Animated.View pointerEvents="none" style={[styles.oversize, { transform: [{ translateX }, { translateY }, { scale }] }]}>
      <Image source={backgroundImageSource(source)} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
    </Animated.View>
  );
}

const pct = `${-BACKGROUND_OVERSCAN * 100}%` as const;
const styles = StyleSheet.create({
  oversize: { position: 'absolute', left: pct, right: pct, top: pct, bottom: pct },
});
