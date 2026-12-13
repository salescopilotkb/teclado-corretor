/**
 * Desenhos dos cards do Início (layout novo), feitos com Views e SVG (nada de imagem):
 *  - CardGlow: o fundo escuro com o brilho coral dos cards grandes;
 *  - KeycapsArt: teclas escuras inclinadas, com a tecla do K acesa em coral;
 *  - PhoneMenuArt: a quina de um celular com o menu do teclado KEYCON e as teclas.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { brand, useColors } from '../../keyboard/theme';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { KeyconMark } from '../../keyboard/components/KeyconLogo';

let glowId = 0;

/**
 * Fundo de card com brilho coral. `from`: de onde vem a luz (esquerda no card do
 * teclado, direita no da organização).
 */
export const CardGlow = memo(({ from = 'left', strength = 1 }: { from?: 'left' | 'right'; strength?: number }) => {
  const colors = useColors();
  const dark = colors.scheme === 'dark';
  const [id] = React.useState(() => `kc-glow-${++glowId}`);
  const base = dark ? '#141418' : '#FFFFFF';
  const coral = brand.coral;
  const k = strength * (dark ? 1 : 0.6);
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        {/* Luz coral entrando pela esquerda e escurecendo até o meio */}
        <LinearGradient id={`${id}-l`} x1="0" y1="0.3" x2="1" y2="0.7">
          <Stop offset="0" stopColor="#B8533C" stopOpacity={0.75 * k} />
          <Stop offset="0.45" stopColor="#6B3326" stopOpacity={0.45 * k} />
          <Stop offset="0.8" stopColor={coral} stopOpacity={0} />
        </LinearGradient>
        {/* Brilho atrás do desenho (no alto à direita) */}
        <RadialGradient id={`${id}-r`} cx={from === 'left' ? '0.78' : '0.62'} cy="0" rx="0.35" ry="0.8">
          <Stop offset="0" stopColor={coral} stopOpacity={0.55 * k} />
          <Stop offset="1" stopColor={coral} stopOpacity={0} />
        </RadialGradient>
        {/* Vidro: um pouco mais claro em cima */}
        <LinearGradient id={`${id}-g`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={dark ? 0.06 : 0} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill={base} fillOpacity={dark ? 0.94 : 0.85} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}-l)`} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}-r)`} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}-g)`} />
    </Svg>
  );
});

/** Fundo de vidro dos cards pequenos: mais claro no canto de cima, à esquerda. */
export const CardSheen = memo(() => {
  const colors = useColors();
  const [id] = React.useState(() => `kc-sheen-${++glowId}`);
  if (colors.scheme !== 'dark') return null;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.09} />
          <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity={0.02} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill="#1A1B20" fillOpacity={0.9} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
    </Svg>
  );
});

/** Quadrado coral em degradê com um ícone branco (o "app" do card). */
export const CoralTile = memo(({ icon, width = 64, height = 64, iconSize = 34 }: { icon: IconName; width?: number; height?: number; iconSize?: number }) => {
  const [id] = React.useState(() => `kc-tile-${++glowId}`);
  return (
    <View style={[tileStyles.tile, { width, height, borderRadius: Math.min(width, height) * 0.3 }]}>
      <Svg style={StyleSheet.absoluteFill} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0.4" y2="1">
            <Stop offset="0" stopColor="#FF9C80" />
            <Stop offset="1" stopColor="#E4573D" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={`url(#${id})`} />
      </Svg>
      {/* Numa View: na web, o SVG de fundo (absoluto) ficaria por cima do ícone */}
      <View>
        <Icon name={icon} size={iconSize} color="#FFFFFF" strokeWidth={1.8} />
      </View>
    </View>
  );
});

/** Um teclado escuro inclinado, com a borda coral acesa e a tecla do K brilhando. */
export const KeycapsArt = memo(() => {
  const size = 46;
  const gap = 8;
  const keys: Array<[number, number]> = [];
  for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) keys.push([c, r]);
  return (
    <View pointerEvents="none" style={artStyles.chassis}>
      {keys.map(([c, r]) => {
        const lit = c === 0 && r === 2;
        return (
          <View
            key={`${c}-${r}`}
            style={[
              artStyles.keycap,
              { left: 12 + c * (size + gap), top: 10 + r * (size + gap), width: size, height: size },
              lit && artStyles.keycapLit,
            ]}>
            {lit && <KeyconMark size={19} />}
          </View>
        );
      })}
    </View>
  );
});

const MENU_ICONS: IconName[] = ['pasta', 'caixa', 'atalhos', 'calendario', 'clientes', 'mais'];

/** Quina de um celular com o menu do teclado KEYCON e as teclas. */
export const PhoneMenuArt = memo(() => (
  <View pointerEvents="none" style={artStyles.phone}>
    <View style={artStyles.phoneScreen}>
      <View style={artStyles.notch} />
      <View style={artStyles.phoneMenu}>
        <KeyconMark size={15} />
        {MENU_ICONS.map(icon => (
          <Icon key={icon} name={icon} size={15} color="#EDEFF3" strokeWidth={1.8} />
        ))}
      </View>
      {[0, 1].map(row => (
        <View key={row} style={artStyles.phoneKeys}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} style={artStyles.phoneKey} />
          ))}
        </View>
      ))}
    </View>
  </View>
));

const tileStyles = StyleSheet.create({
  tile: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: brand.coral,
    shadowOpacity: 0.55,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
});

const artStyles = StyleSheet.create({
  /** Corpo do teclado: a borda da esquerda acende em coral. */
  chassis: {
    position: 'absolute',
    left: '72%',
    top: -52,
    width: 230,
    height: 290,
    borderRadius: 34,
    backgroundColor: '#0C0D10',
    borderWidth: 2,
    borderColor: 'rgba(241, 120, 96, 0.35)',
    borderLeftColor: '#FF9A7E',
    borderBottomColor: '#FF9A7E',
    shadowColor: brand.coral,
    shadowOpacity: 0.9,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    transform: [{ rotate: '24deg' }],
  },
  keycap: {
    position: 'absolute',
    borderRadius: 11,
    backgroundColor: '#24262C',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.7,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 5 },
  },
  keycapLit: {
    backgroundColor: '#2C2A2C',
    borderColor: 'rgba(241, 120, 96, 0.55)',
    shadowColor: brand.coral,
    shadowOpacity: 0.55,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    transform: [{ rotate: '-24deg' }],
  },
  phone: {
    position: 'absolute',
    left: '54%',
    top: 30,
    width: 300,
    height: 260,
    borderRadius: 38,
    padding: 7,
    backgroundColor: '#08090B',
    borderWidth: 2,
    borderColor: 'rgba(241, 120, 96, 0.25)',
    borderLeftColor: '#FF9A7E',
    borderTopColor: '#E97A60',
    shadowColor: brand.coral,
    shadowOpacity: 0.85,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
    transform: [{ rotate: '-5deg' }],
  },
  phoneScreen: {
    flex: 1,
    borderRadius: 31,
    backgroundColor: '#17181D',
    paddingTop: 30,
    paddingHorizontal: 9,
    gap: 9,
    overflow: 'hidden',
  },
  notch: { position: 'absolute', top: 10, left: '38%', width: 56, height: 8, borderRadius: 4, backgroundColor: '#050506' },
  phoneMenu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 10,
    height: 34,
    borderRadius: 9,
    backgroundColor: '#25272E',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  phoneKeys: { flexDirection: 'row', gap: 6 },
  phoneKey: {
    width: 32,
    height: 34,
    borderRadius: 7,
    backgroundColor: '#26282F',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
  },
});
