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

/**
 * Teclado em isometria (vista de cima, inclinado para trás e girado), levemente em 3D:
 * cada tecla tem a lateral mais escura embaixo (a espessura), e o corpo do teclado tem a
 * borda coral acesa. A tecla do K fica acesa, com o K deitado na tecla (mesma isometria).
 * A espessura vai para baixo da tela: no plano do teclado (girado ROT graus), o "para
 * baixo" é (sen ROT, cos ROT).
 */
const KEY_ROT = 38;
const KEY_DEPTH = (k: number) => ({ x: Math.sin((KEY_ROT * Math.PI) / 180) * k, y: Math.cos((KEY_ROT * Math.PI) / 180) * k });

export const KeycapsArt = memo(() => {
  const size = 58;
  const gap = 11;
  const keys: Array<[number, number]> = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) keys.push([c, r]);
  const side = KEY_DEPTH(8);
  const slab = KEY_DEPTH(14);
  return (
    <View pointerEvents="none" style={artStyles.keysStage}>
      <View style={artStyles.keysPlane}>
        {/* Espessura do corpo do teclado (embaixo) e o corpo */}
        <View style={[artStyles.chassisSide, { left: slab.x, top: slab.y }]} />
        <View style={artStyles.chassis} />
        {keys.map(([c, r]) => {
          const lit = c === 0 && r === 1;
          const left = 14 + c * (size + gap);
          const top = 14 + r * (size + gap);
          return (
            <React.Fragment key={`${c}-${r}`}>
              <View style={[artStyles.keySide, lit && artStyles.keySideLit, { left: left + side.x, top: top + side.y, width: size, height: size }]} />
              <View style={[artStyles.keycap, lit && artStyles.keycapLit, { left, top, width: size, height: size }]}>
                {lit && <KeyconMark size={30} />}
              </View>
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
});

const MENU_ICONS: IconName[] = ['pasta', 'caixa', 'atalhos', 'calendario', 'clientes', 'mais'];

/**
 * Celular deitado em perspectiva (inclinado para trás e girado), levemente em 3D: a
 * lateral com a borda coral aparece embaixo; na tela, o menu do teclado KEYCON e as teclas.
 */
export const PhoneMenuArt = memo(() => {
  const side = { x: 5, y: 9 };
  return (
    <View pointerEvents="none" style={artStyles.phoneStage}>
      <View style={artStyles.phonePlane}>
        <View style={[artStyles.phoneSide, { left: side.x, top: side.y }]} />
        <View style={artStyles.phone}>
          <View style={artStyles.phoneScreen}>
            <View style={artStyles.notch} />
            <View style={artStyles.phoneMenu}>
              <KeyconMark size={17} />
              {MENU_ICONS.map(icon => (
                <View key={icon}>
                  <Icon name={icon} size={17} color="#EDEFF3" strokeWidth={1.8} />
                </View>
              ))}
            </View>
            {[0, 1, 2].map(row => (
              <View key={row} style={artStyles.phoneKeys}>
                {Array.from({ length: 7 }, (_, i) => (
                  <View key={i} style={artStyles.phoneKey} />
                ))}
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
});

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
  // ── Teclado em isometria ──
  keysStage: { position: 'absolute', right: -112, top: -62, width: 230, height: 300 },
  keysPlane: {
    width: 230,
    height: 300,
    transform: [{ perspective: 900 }, { rotateX: '46deg' }, { rotateZ: `${KEY_ROT}deg` }],
  },
  chassis: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 230,
    height: 300,
    borderRadius: 30,
    backgroundColor: '#0E0F12',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 160, 136, 0.55)',
  },
  chassisSide: {
    position: 'absolute',
    width: 230,
    height: 300,
    borderRadius: 30,
    backgroundColor: '#C9583F',
    shadowColor: brand.coral,
    shadowOpacity: 0.9,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  keySide: { position: 'absolute', borderRadius: 13, backgroundColor: '#07080A' },
  keySideLit: { backgroundColor: '#8E3B2A' },
  keycap: {
    position: 'absolute',
    borderRadius: 13,
    backgroundColor: '#25272D',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    borderTopColor: 'rgba(255, 255, 255, 0.2)',
    borderLeftColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  keycapLit: {
    backgroundColor: '#2F2A2A',
    borderColor: 'rgba(255, 170, 150, 0.75)',
    shadowColor: brand.coral,
    shadowOpacity: 0.8,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
  },
  // ── Celular em perspectiva ──
  phoneStage: { position: 'absolute', right: -70, top: 18, width: 300, height: 250 },
  phonePlane: {
    width: 300,
    height: 250,
    transform: [{ perspective: 700 }, { rotateX: '42deg' }, { rotateY: '-14deg' }, { rotateZ: '-16deg' }],
  },
  phoneSide: {
    position: 'absolute',
    width: 300,
    height: 250,
    borderRadius: 38,
    backgroundColor: '#B8513B',
    shadowColor: brand.coral,
    shadowOpacity: 0.9,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 0 },
  },
  phone: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 300,
    height: 250,
    borderRadius: 38,
    padding: 7,
    backgroundColor: '#08090B',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 160, 136, 0.6)',
  },
  phoneScreen: {
    flex: 1,
    borderRadius: 31,
    backgroundColor: '#17181D',
    paddingTop: 28,
    paddingHorizontal: 10,
    gap: 8,
    overflow: 'hidden',
  },
  notch: { position: 'absolute', top: 10, left: '40%', width: 56, height: 8, borderRadius: 4, backgroundColor: '#050506' },
  phoneMenu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 15,
    paddingHorizontal: 12,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#25272E',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  phoneKeys: { flexDirection: 'row', gap: 6 },
  phoneKey: {
    width: 32,
    height: 34,
    borderRadius: 7,
    backgroundColor: '#26282F',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
});
