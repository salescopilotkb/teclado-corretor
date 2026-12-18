/**
 * HomeCarousel — cards do Início que passam sozinhos para o lado (um de cada vez).
 * ---------------------------------------------------------------------------
 * A cada INTERVAL_MS vai para o próximo (e do último volta ao primeiro). Enquanto
 * o dedo está no carrossel ele espera; arrastar troca de card na hora. As bolinhas
 * embaixo mostram em qual card está.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { makeStyles } from '../../keyboard/theme';

const INTERVAL_MS = 5500;
/** Espaço para o brilho dos cards (a mesma margem da página do Início). */
const GLOW_ROOM = 12;

export function HomeCarousel({ slides: all, testID }: { slides: React.ReactNode[]; testID?: string }) {
  // Card que não vale para esta conta chega como null
  const slides = all.filter(Boolean);
  const styles = useStyles();
  const scroll = useRef<ScrollView>(null);
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const touching = useRef(false);
  const count = slides.length;

  // Passa sozinho (para enquanto a pessoa segura o card)
  useEffect(() => {
    if (count < 2 || !width) return;
    const timer = setInterval(() => {
      if (touching.current) return;
      setIndex(current => {
        const next = (current + 1) % count;
        scroll.current?.scrollTo({ x: next * width, animated: true });
        return next;
      });
    }, INTERVAL_MS);
    return () => clearInterval(timer);
  }, [count, width]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w && w !== width) setWidth(w);
  };

  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!width) return;
    setIndex(Math.max(0, Math.min(count - 1, Math.round(e.nativeEvent.contentOffset.x / width))));
  };

  return (
    <View testID={testID} style={styles.wrap} onLayout={onLayout}>
      <ScrollView
        ref={scroll}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        onTouchStart={() => (touching.current = true)}
        onTouchEnd={() => (touching.current = false)}
        onTouchCancel={() => (touching.current = false)}
        onMomentumScrollEnd={onEnd}
        scrollEventThrottle={64}>
        {slides.map((slide, i) => (
          <View key={i} style={[styles.slide, width ? { width } : styles.measuring]}>
            {slide}
          </View>
        ))}
      </ScrollView>
      {count > 1 ? (
        <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {slides.map((_, i) => (
            <View key={i} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  // Passa da margem da página: o brilho em volta dos cards não fica cortado pela rolagem
  wrap: { marginHorizontal: -GLOW_ROOM, marginVertical: -GLOW_ROOM / 1.5, gap: 2 },
  // Os cards da mesma altura (o mais alto manda)
  slide: { alignSelf: 'stretch', paddingHorizontal: GLOW_ROOM, paddingVertical: GLOW_ROOM / 1.5 },
  /** Antes de medir a largura: o card não aparece pela metade. */
  measuring: { width: 1, opacity: 0 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingBottom: GLOW_ROOM / 1.5 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotOn: { width: 18, backgroundColor: colors.primary },
}));
