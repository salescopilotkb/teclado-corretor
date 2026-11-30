/**
 * Cena do liquid glass no app (Android e iPhone): desenha a aurora com o Skia atrás
 * de tudo e diz às peças de vidro (GlassPane) onde ela está na tela, para cada peça
 * calcular o fundo exato que fica atrás dela. Na web o arquivo GlassScene.web.tsx
 * usa o componente <liquid-glass> original.
 *
 * Android 13+ (nativeGlass.ts): a aurora e as telas ficam dentro da View nativa
 * KeyconLiquidGlass, e as peças "flutuantes" (a barra de baixo e a bolha) são
 * desenhadas pela GPU por cima delas, deformando o que passa por baixo a cada quadro.
 * O `overlay` (a barra, com os ícones) fica por cima, FORA dessa View: os ícones não
 * são deformados pelo próprio vidro.
 *
 * Fora da paleta de vidro, ou sem o Skia, fica a Aurora em SVG de antes e as peças
 * usam o vidro desenhado (LiquidSheen).
 */
import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { backgroundImageSource, useBackground } from '../backgrounds';
import { useColors } from '../../keyboard/theme';
import { useLiteMode } from '../../keyboard/hooks/useLiteMode';
import { BACKGROUND_OVERSCAN, backgroundParallax, MovingBackground } from './MovingBackground';
import { LiquidGlassNativeView } from './nativeGlass';
import type { NativeGlassShape } from './nativeGlass';
import { glassAurora } from './palette';
import { loadGlassSkia } from './skia';
import type { GlassSkia } from './skia';

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface GlassSceneValue {
  /** Onde a cena está na janela (as peças medem a própria posição na janela). */
  frame: Frame;
  /** Uniforms da aurora, iguais para o fundo e para todas as peças. */
  aurora: Record<string, number | number[]>;
  gl: GlassSkia;
  /** Vidro nativo (Android 13+): as peças flutuantes só dizem onde estão. */
  nativeGlass: boolean;
  /** Põe (ou tira, com null) uma peça flutuante no vidro nativo. `order`: as de cima por último. */
  setShape: (id: string, shape: (NativeGlassShape & { order: number }) | null) => void;
  /** A imagem do plano de fundo, para o vidro do Skia refratar (null enquanto carrega: aurora). */
  backdropImage: SkImage | null;
  /** Onde a imagem do fundo fica (com a sobra das bordas), em coordenadas da cena. */
  backdropRect: Frame | null;
}

type SkImage = import('@shopify/react-native-skia').SkImage;

export const GlassSceneContext = createContext<GlassSceneValue | null>(null);

const sameFrame = (a: Frame | null, b: Frame) =>
  !!a && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.width - b.width) < 0.5 && Math.abs(a.height - b.height) < 0.5;

type OrderedShape = NativeGlassShape & { order: number };

const sameShape = (a: OrderedShape | undefined, b: OrderedShape) =>
  !!a && (Object.keys(b) as (keyof OrderedShape)[]).every(k => (k === 'tint' ? a.tint.join() === b.tint.join() : a[k] === b[k]));

export function GlassScene({ style, children, overlay }: { style?: StyleProp<ViewStyle>; children: ReactNode; overlay?: ReactNode }) {
  const colors = useColors();
  const gl = colors.glass ? loadGlassSkia() : null;
  const ref = useRef<View>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  const [shapes, setShapes] = useState<Record<string, OrderedShape>>({});
  const NativeGlass = gl ? LiquidGlassNativeView : null;
  // Plano de fundo escolhido (Ajustes › Aparência): a imagem que desliza devagar
  const background = useBackground(colors.scheme);
  // Modo leve (celular fraco, economia de bateria): o fundo fica parado
  const lite = useLiteMode();
  // A mesma imagem para o vidro do Skia refratar (ícones de vidro)
  const [backdropImage, setBackdropImage] = useState<SkImage | null>(null);
  useEffect(() => {
    if (!gl?.glassImage) return;
    let alive = true;
    const uri = Image.resolveAssetSource(backgroundImageSource(background.source) as never)?.uri;
    if (!uri) return;
    gl.skia.Skia.Data.fromURI(uri)
      .then(data => {
        const image = gl.skia.Skia.Image.MakeImageFromEncoded(data);
        if (alive) setBackdropImage(image);
      })
      .catch(() => {
        if (alive) setBackdropImage(null);
      });
    return () => {
      alive = false;
    };
  }, [gl, background.source]);

  const measure = useCallback(() => {
    ref.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) setFrame(f => (sameFrame(f, { x, y, width, height }) ? f : { x, y, width, height }));
    });
  }, []);

  const setShape = useCallback((id: string, shape: OrderedShape | null) => {
    setShapes(prev => {
      if (!shape) {
        if (!(id in prev)) return prev;
        const { [id]: _gone, ...rest } = prev;
        return rest;
      }
      return sameShape(prev[id], shape) ? prev : { ...prev, [id]: shape };
    });
  }, []);

  const aurora = useMemo(() => {
    if (!frame) return null;
    const a = glassAurora(colors);
    return {
      uScene: [frame.width, frame.height],
      uTime: a.time,
      uBase: a.base,
      uC0: a.spots[0],
      uC1: a.spots[1],
      uC2: a.spots[2],
      uC3: a.spots[3],
      uLines: a.lines,
      uDim: a.dim,
    };
  }, [colors, frame]);

  // A imagem do fundo ocupa a cena mais a sobra das bordas (ver MovingBackground)
  const backdropRect = useMemo(
    () =>
      frame
        ? {
            x: -frame.width * BACKGROUND_OVERSCAN,
            y: -frame.height * BACKGROUND_OVERSCAN,
            width: frame.width * (1 + 2 * BACKGROUND_OVERSCAN),
            height: frame.height * (1 + 2 * BACKGROUND_OVERSCAN),
          }
        : null,
    [frame],
  );

  const value = useMemo(
    () => (gl && frame && aurora ? { frame, aurora, gl, nativeGlass: !!NativeGlass, setShape, backdropImage, backdropRect } : null),
    [gl, frame, aurora, NativeGlass, setShape, backdropImage, backdropRect],
  );

  // Toques em qualquer lugar da tela: o fundo se inclina para o dedo (sem pegar o toque)
  const touchAt = (e: GestureResponderEvent) => {
    if (lite || !frame) return;
    backgroundParallax.toward(e.nativeEvent.pageX - frame.x, e.nativeEvent.pageY - frame.y, frame.width, frame.height);
  };
  const touchHandlers = {
    onTouchStart: touchAt,
    onTouchEnd: () => backgroundParallax.release(),
    onTouchCancel: () => backgroundParallax.release(),
  };

  // A barra (peça 0) e a bolha (peça 1), para o shader nativo
  const nativeShapes = useMemo(
    () =>
      Object.values(shapes)
        .sort((a, b) => a.order - b.order)
        .map(({ order: _order, ...shape }) => shape),
    [shapes],
  );

  const picture = <MovingBackground source={background.source} still={lite} />;
  if (!gl) {
    return (
      <View style={style} {...touchHandlers}>
        {picture}
        {children}
        {overlay ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {overlay}
          </View>
        ) : null}
      </View>
    );
  }
  // O plano de fundo atrás de tudo (no Android 13+, dentro da View do vidro nativo)
  const backdrop = (
    <View ref={ref} collapsable={false} style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={measure}>
      {picture}
    </View>
  );
  return (
    <View style={style} {...touchHandlers}>
      <GlassSceneContext.Provider value={value}>
        {NativeGlass ? (
          // Aurora + telas na View nativa: o vidro flutuante é desenhado pela GPU por cima delas
          <NativeGlass style={styles.fill} shapes={nativeShapes}>
            {backdrop}
            {children}
          </NativeGlass>
        ) : (
          <>
            {backdrop}
            {children}
          </>
        )}
        {overlay ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
            {overlay}
          </View>
        ) : null}
      </GlassSceneContext.Provider>
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
