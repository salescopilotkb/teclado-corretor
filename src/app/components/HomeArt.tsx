/**
 * Desenhos dos cards do Início (layout novo), feitos com Views e SVG (nada de imagem):
 *  - KeycapsArt: teclas escuras inclinadas, com a tecla do K acesa em coral;
 *  - PhoneMenuArt: a quina de um celular com o menu do teclado KEYCON e as teclas;
 *  - LockerArt: o mesmo celular, com o Locker na tela (pastas, fotos, vídeo e PDF).
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { brand } from '../../keyboard/theme';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { KeyconMark } from '../../keyboard/components/KeyconLogo';

let glowId = 0;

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
    <View
      pointerEvents="none"
      // Desenho parado: vira uma imagem pronta na placa de vídeo. Sem isso, a perspectiva 3D
      // com sombras era redesenhada a cada quadro e o Início travava ao rolar (Android)
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={artStyles.keysStage}>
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
 * Celular: inclinado para trás (o topo longe), com o lado ESQUERDO mais perto (maior) e o
 * direito sumindo ao fundo, e girado subindo para a direita. A espessura vai para baixo da
 * tela: no plano girado PHONE_ROT graus, o "para baixo" é (sen PHONE_ROT, cos PHONE_ROT).
 */
const PHONE_ROT = -16;
const PHONE_THICK = 12;
const PHONE_LAYERS = Array.from({ length: PHONE_THICK }, (_, i) => {
  const k = PHONE_THICK - i;
  const a = (PHONE_ROT * Math.PI) / 180;
  // A de baixo escura, a de cima (logo abaixo da tela) coral
  const t = i / (PHONE_THICK - 1);
  const shade = Math.round(70 + t * 114);
  return { x: Math.sin(a) * k, y: Math.cos(a) * k, color: `rgb(${shade}, ${Math.round(shade * 0.44)}, ${Math.round(shade * 0.32)})` };
});

/**
 * Celular deitado em perspectiva (inclinado para trás e girado), levemente em 3D: a
 * lateral com a borda coral aparece embaixo; na tela, o que vier em `children`.
 */
const PhoneArt = ({ children }: { children: React.ReactNode }) => (
  <View
      pointerEvents="none"
      // Desenho parado: vira uma imagem pronta na placa de vídeo. Sem isso, a perspectiva 3D
      // com sombras era redesenhada a cada quadro e o Início travava ao rolar (Android)
      renderToHardwareTextureAndroid
      shouldRasterizeIOS
      style={artStyles.phoneStage}>
    <View style={artStyles.phonePlane}>
      {/* Espessura: camadas empilhadas (a de baixo mais escura), para o celular ter corpo */}
      {PHONE_LAYERS.map((layer, i) => (
        <View key={i} style={[artStyles.phoneSide, { left: layer.x, top: layer.y, backgroundColor: layer.color }]} />
      ))}
      <View style={artStyles.phone}>
        <View style={artStyles.phoneScreen}>
          <View style={artStyles.notch} />
          {children}
        </View>
      </View>
    </View>
  </View>
);

/** O celular com o menu do teclado KEYCON e as teclas. */
export const PhoneMenuArt = memo(() => {
  return (
    <PhoneArt>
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
    </PhoneArt>
  );
});

/** Miniaturas do Locker: foto, vídeo, PDF e foto (o ícone no meio, a de vídeo com o play). */
const LOCKER_TILES: Array<{ icon: IconName; lit?: boolean }> = [
  { icon: 'foto', lit: true },
  { icon: 'video' },
  { icon: 'arquivos' },
  { icon: 'foto' },
];

/** O celular com o Locker aberto: a barra do Locker, duas pastas e as miniaturas. */
export const LockerArt = memo(() => {
  return (
    <PhoneArt>
      <View style={artStyles.lockerBar}>
        <View style={artStyles.lockerBarDot} />
        <View style={artStyles.lockerBarTitle} />
        <View style={artStyles.flexSpacer} />
        <View>
          <Icon name="nuvem" size={16} color="#FFB4A3" strokeWidth={1.8} />
        </View>
      </View>
      {[0, 1].map(row => (
        <View key={row} style={artStyles.lockerFolder}>
          <View>
            <Icon name="pasta" size={17} color={brand.coral} strokeWidth={1.8} />
          </View>
          <View style={[artStyles.lockerLine, { width: row === 0 ? 96 : 70 }]} />
          <View style={artStyles.flexSpacer} />
          <View style={artStyles.lockerChip} />
        </View>
      ))}
      <View style={artStyles.lockerGrid}>
        {LOCKER_TILES.map((tile, i) => (
          <View key={i} style={[artStyles.lockerTile, tile.lit && artStyles.lockerTileLit]}>
            <Icon name={tile.icon} size={20} color={tile.lit ? '#FFFFFF' : '#C9CDD6'} strokeWidth={1.8} />
          </View>
        ))}
      </View>
    </PhoneArt>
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

/** Folga do palco dos desenhos 3D (ver keysStage). */
const ART_ROOM = 110;

const artStyles = StyleSheet.create({
  // ── Teclado em isometria ──
  // Folga em volta (ART_ROOM): o desenho vira uma imagem pronta do tamanho do palco, e a
  // perspectiva passa do tamanho do plano; sem folga, ele saía cortado reto
  keysStage: { position: 'absolute', right: -112 - ART_ROOM, top: -62 - ART_ROOM, width: 230 + ART_ROOM * 2, height: 300 + ART_ROOM * 2, padding: ART_ROOM },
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
  phoneStage: { position: 'absolute', right: -84 - ART_ROOM, top: 22 - ART_ROOM, width: 300 + ART_ROOM * 2, height: 250 + ART_ROOM * 2, padding: ART_ROOM },
  phonePlane: {
    width: 300,
    height: 250,
    transform: [{ perspective: 700 }, { rotateX: '46deg' }, { rotateY: '18deg' }, { rotateZ: `${PHONE_ROT}deg` }],
  },
  phoneSide: {
    position: 'absolute',
    width: 300,
    height: 250,
    borderRadius: 38,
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
  // ── Locker na tela do celular ──
  flexSpacer: { flex: 1 },
  lockerBar: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 26, paddingHorizontal: 8 },
  lockerBarDot: { width: 4, height: 14, borderRadius: 2, backgroundColor: brand.coral },
  lockerBarTitle: { width: 70, height: 9, borderRadius: 5, backgroundColor: '#EDEFF3' },
  lockerFolder: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#25272E',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  lockerLine: { height: 7, borderRadius: 4, backgroundColor: '#6B7180' },
  lockerChip: { width: 34, height: 14, borderRadius: 7, backgroundColor: 'rgba(233, 104, 78, 0.35)' },
  lockerGrid: { flexDirection: 'row', gap: 8 },
  lockerTile: {
    width: 56,
    height: 56,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2A2D35',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  lockerTileLit: { backgroundColor: '#C9583F', borderColor: 'rgba(255, 170, 150, 0.8)' },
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
