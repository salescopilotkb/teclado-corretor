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
import React, { createContext, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { backgroundImageSource, backgroundUniforms, useBackground } from '../backgrounds';
import { useColors } from '../../keyboard/theme';
import { useLiteMode } from '../../keyboard/hooks/useLiteMode';
import { backgroundTouch, setBackgroundAnimation, useBackgroundFrame } from './backgroundClock';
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
  /**
   * Uniforms fixos do plano de fundo animado (desenho, cores, tamanho da cena): o vidro do
   * Skia refrata o mesmo fundo (o tempo e o toque vêm de backgroundClock). null: aurora.
   */
  background: Record<string, number | number[]> | null;
}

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
  // Plano de fundo escolhido (Ajustes › Aparência): desenhado e animado pela GPU
  const background = useBackground(colors.scheme);
  // Modo leve (celular fraco, economia de bateria): o fundo fica parado
  const lite = useLiteMode();
  useEffect(() => setBackgroundAnimation(!lite), [lite]);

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

  const bgUniforms = useMemo(
    () => (gl?.background && gl.glassBackground && frame ? backgroundUniforms(colors.scheme, background.id, frame) : null),
    [gl, frame, colors.scheme, background.id],
  );

  const value = useMemo(
    () => (gl && frame && aurora ? { frame, aurora, gl, nativeGlass: !!NativeGlass, setShape, background: bgUniforms } : null),
    [gl, frame, aurora, NativeGlass, setShape, bgUniforms],
  );

  // Toques em qualquer lugar da tela: o fundo reage ao dedo (sem pegar o toque para si)
  const touchAt = (e: GestureResponderEvent) => [e.nativeEvent.pageX - (frame?.x ?? 0), e.nativeEvent.pageY - (frame?.y ?? 0)] as const;
  const touchHandlers = bgUniforms
    ? {
        onTouchStart: (e: GestureResponderEvent) => backgroundTouch.start(...touchAt(e)),
        onTouchMove: (e: GestureResponderEvent) => backgroundTouch.move(...touchAt(e)),
        onTouchEnd: () => backgroundTouch.end(),
        onTouchCancel: () => backgroundTouch.end(),
      }
    : {};

  // A barra (peça 0) e a bolha (peça 1), para o shader nativo
  const nativeShapes = useMemo(
    () =>
      Object.values(shapes)
        .sort((a, b) => a.order - b.order)
        .map(({ order: _order, ...shape }) => shape),
    [shapes],
  );

  const picture = (
    <Image source={backgroundImageSource(background.source)} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />
  );
  if (!gl) {
    return (
      <View style={style}>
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
  // O plano de fundo atrás de tudo (no Android 13+, dentro da View do vidro nativo):
  // animado pela GPU; a imagem parada enquanto a cena mede o tamanho
  const backdrop = (
    <View ref={ref} collapsable={false} style={StyleSheet.absoluteFill} pointerEvents="none" onLayout={measure}>
      {bgUniforms && gl.background ? <AnimatedBackground gl={gl} uniforms={bgUniforms} /> : picture}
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

/**
 * O fundo animado: só este canvas redesenha a cada quadro (o resto das telas e as peças
 * de vidro não), em meia resolução. Parado (sem toque por alguns segundos), não redesenha.
 */
const AnimatedBackground = memo(({ gl, uniforms }: { gl: GlassSkia; uniforms: Record<string, number | number[]> }) => {
  const { time, touch } = useBackgroundFrame();
  const { Canvas, Fill, Group, Shader } = gl.skia;
  const [width, height] = uniforms.uScene as number[];
  // Meia resolução (4× menos pixels para a GPU) e ampliado: o desenho é liso, não perde
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: width / 4, top: height / 4, width: width / 2, height: height / 2, transform: [{ scale: 2 }] }}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Group transform={[{ scale: 0.5 }]}>
          <Fill>
            <Shader source={gl.background!} uniforms={{ ...uniforms, uTime: time, uTouch: touch }} />
          </Fill>
        </Group>
      </Canvas>
    </View>
  );
});

const styles = StyleSheet.create({ fill: { flex: 1 } });
