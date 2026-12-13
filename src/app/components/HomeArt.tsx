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
  const base = dark ? '#16171C' : '#FFFFFF';
  const coral = brand.coral;
  return (
    <Svg style={StyleSheet.absoluteFill} pointerEvents="none" preserveAspectRatio="none" viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id={`${id}-l`} x1={from === 'left' ? '0' : '1'} y1="0" x2={from === 'left' ? '1' : '0'} y2="0.2">
          <Stop offset="0" stopColor={coral} stopOpacity={(dark ? 0.42 : 0.28) * strength} />
          <Stop offset="0.55" stopColor={coral} stopOpacity={(dark ? 0.1 : 0.08) * strength} />
          <Stop offset="1" stopColor={coral} stopOpacity={0} />
        </LinearGradient>
        <RadialGradient id={`${id}-r`} cx={from === 'left' ? '0.85' : '0.75'} cy="0.15" rx="0.5" ry="0.7">
          <Stop offset="0" stopColor={coral} stopOpacity={(dark ? 0.3 : 0.18) * strength} />
          <Stop offset="1" stopColor={coral} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x="0" y="0" width="100" height="100" fill={base} fillOpacity={dark ? 0.92 : 0.85} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}-l)`} />
      <Rect x="0" y="0" width="100" height="100" fill={`url(#${id}-r)`} />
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

/** Teclas escuras inclinadas, a do meio acesa com o K. */
export const KeycapsArt = memo(() => {
  const keys = [
    [0, 0], [1, 0],
    [0, 1], [1, 1], [2, 1],
    [1, 2], [2, 2],
  ];
  const size = 50;
  const gap = 10;
  return (
    <View pointerEvents="none" style={artStyles.keycaps}>
      {keys.map(([c, r]) => {
        const lit = c === 1 && r === 1;
        return (
          <View
            key={`${c}-${r}`}
            style={[
              artStyles.keycap,
              { left: c * (size + gap), top: r * (size + gap), width: size, height: size },
              lit && artStyles.keycapLit,
            ]}>
            {lit && <KeyconMark size={20} />}
          </View>
        );
      })}
    </View>
  );
});

const MENU_ICONS: IconName[] = ['pasta', 'caixa', 'atalhos', 'calendario', 'clientes', 'mais'];

/** Quina de um celular com o menu do teclado KEYCON e as teclas embaixo. */
export const PhoneMenuArt = memo(() => (
  <View pointerEvents="none" style={artStyles.phone}>
    <View style={artStyles.phoneScreen}>
      <View style={artStyles.phoneMenu}>
        <KeyconMark size={13} />
        {MENU_ICONS.map(icon => (
          <Icon key={icon} name={icon} size={13} color="#E6E8EC" strokeWidth={1.8} />
        ))}
      </View>
      {[0, 1].map(row => (
        <View key={row} style={artStyles.phoneKeys}>
          {Array.from({ length: 7 }, (_, i) => (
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
  keycaps: {
    position: 'absolute',
    right: -62,
    top: -34,
    width: 180,
    height: 180,
    transform: [{ rotate: '-28deg' }, { skewX: '8deg' }],
  },
  keycap: {
    position: 'absolute',
    borderRadius: 12,
    backgroundColor: '#1B1D23',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 8,
    shadowOffset: { width: 2, height: 6 },
  },
  keycapLit: {
    backgroundColor: '#2A1E1C',
    borderColor: 'rgba(241, 120, 96, 0.75)',
    shadowColor: brand.coral,
    shadowOpacity: 0.7,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
  },
  phone: {
    position: 'absolute',
    right: -58,
    bottom: -36,
    width: 210,
    height: 165,
    borderRadius: 30,
    padding: 6,
    backgroundColor: '#0D0E12',
    borderWidth: 2,
    borderColor: 'rgba(241, 120, 96, 0.8)',
    shadowColor: brand.coral,
    shadowOpacity: 0.6,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
    transform: [{ rotate: '-12deg' }],
  },
  phoneScreen: {
    flex: 1,
    borderRadius: 24,
    backgroundColor: '#15161B',
    paddingTop: 24,
    paddingHorizontal: 8,
    gap: 6,
    overflow: 'hidden',
  },
  phoneMenu: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#22242B',
    borderWidth: 1,
    borderColor: 'rgba(241, 120, 96, 0.35)',
  },
  phoneKeys: { flexDirection: 'row', gap: 5 },
  phoneKey: {
    flex: 1,
    height: 24,
    borderRadius: 5,
    backgroundColor: '#24262D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
});
