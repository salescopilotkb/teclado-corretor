/**
 * Liquid glass nativo (Android 13+): a View KeyconLiquidGlass (LiquidGlassView.kt)
 * envolve o fundo e as telas e a GPU desenha a barra de vidro por cima do que está
 * nela, a cada quadro, deformando de verdade o que passa por baixo. O JS só diz onde
 * estão as peças (`shapes`).
 *
 * Sem suporte (Android 12 ou antes, iPhone, shader recusado): `LiquidGlassNativeView`
 * é null e as peças usam o vidro do Skia de sempre (que refrata só a aurora).
 */
import { Platform, requireNativeComponent, UIManager } from 'react-native';
import type { ViewProps } from 'react-native';

/** Uma peça de vidro, em dp, nas coordenadas da cena (o canto de cima da View). */
export interface NativeGlassShape {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
  /** Meia espessura, arredondamento da borda e domo (glassProfile). */
  depth: number;
  rounding: number;
  dome: number;
  ior: number;
  frost: number;
  chroma: number;
  shadow: number;
  /** r, g, b (0–1, sRGB) e a força da cor. */
  tint: number[];
  press: number;
}

type NativeProps = ViewProps & { shapes: NativeGlassShape[] };

const NAME = 'KeyconLiquidGlass';

function isSupported(): boolean {
  if (Platform.OS !== 'android') return false;
  try {
    const config = UIManager.getViewManagerConfig?.(NAME) as { Constants?: { supported?: boolean } } | undefined;
    return !!config?.Constants?.supported;
  } catch {
    return false;
  }
}

/**
 * DESLIGADO: no celular de testes o vidro nativo não aparecia (a barra ficava só com os
 * botões, sem vidro). A barra voltou ao vidro do Skia, o que aparecia antes. O código
 * nativo (LiquidGlassView.kt) continua no app para voltar quando for possível testar
 * com o registro do aparelho.
 */
const NATIVE_GLASS_ENABLED = false;

export const nativeGlassSupported = NATIVE_GLASS_ENABLED && isSupported();

export const LiquidGlassNativeView = nativeGlassSupported ? requireNativeComponent<NativeProps>(NAME) : null;
