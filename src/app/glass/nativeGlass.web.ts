/** Na web não há vidro nativo: o <liquid-glass> faz o vidro (ver nativeGlass.ts). */
import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

export interface NativeGlassShape {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  depth: number;
  rounding: number;
  dome: number;
  ior: number;
  frost: number;
  chroma: number;
  shadow: number;
  tint: number[];
  press: number;
}

export const nativeGlassSupported = false;
export const nativeGlassAvailable = false;

export const LiquidGlassNativeView = null as ComponentType<ViewProps & { shapes: NativeGlassShape[] }> | null;
export const LiquidGlassDeviceView = LiquidGlassNativeView;
