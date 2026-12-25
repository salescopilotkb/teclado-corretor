/**
 * Peças 3D dos cards do Início (pasta do Locker, equipe do Teams, cubos dos Produtos).
 *
 * As peças são imagens prontas, com fundo transparente e separadas em camadas
 * (scripts/home-art), e aqui só se mexem: posição e giro, na parte nativa. Nada é redesenhado
 * a cada quadro, então a rolagem continua leve. Só o app usa isto; o teclado não carrega
 * estas imagens.
 */
import React, { memo } from 'react';
import { Animated, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { useLoop, useMotionAllowed, wave, waveDeg } from '../hooks/useMotion';
import desk from '../../assets/home/mesa.png';
import folder from '../../assets/home/pasta.png';
import team from '../../assets/home/equipe.png';
import teamBase from '../../assets/home/equipe-base.png';
import cubeMain from '../../assets/home/cubo-k.png';
import cubeLeft from '../../assets/home/cubo-esq.png';
import cubeRight from '../../assets/home/cubo-dir.png';

/** Número no app (Metro), endereço na versão de teste do navegador. */
type Art = string | number;

const artSource = (art: Art): ImageSourcePropType => (typeof art === 'string' ? { uri: art } : art);

/** `play`: falso = parado (outra tela na frente, app em segundo plano, "Reduzir movimento"). */
interface SceneProps {
  play: boolean;
}

/** Uma camada do desenho, no tamanho certo e sem esmaecer ao carregar. */
function Layer({ source, width, height, style }: { source: Art; width: number; height: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.layer, { width, height }, style]}>
      <Image source={artSource(source)} style={{ width, height }} resizeMode="stretch" fadeDuration={0} accessible={false} />
    </View>
  );
}

/** Sombra e luz coral no chão, embaixo da peça. */
const Floor = memo(({ id, width, height, style }: { id: string; width: number; height: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[styles.layer, { width, height }, style]}>
    <Svg width={width} height={height}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#F17860" stopOpacity={0.34} />
          <Stop offset="1" stopColor="#F17860" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={width / 2} cy={height / 2} rx={width / 2} ry={height / 2} fill={`url(#${id})`} />
    </Svg>
  </View>
));

/**
 * Camada só da peça que gira. No iPhone, vistas irmãs dividem a mesma profundidade: a metade
 * da peça que vira para trás passava por dentro da mesa ou da base e sumia. Dentro de uma
 * vista própria ela é achatada antes e fica sempre na frente.
 */
const Plane = ({ children }: { children: React.ReactNode }) => (
  <View collapsable={false} style={StyleSheet.absoluteFill}>
    {children}
  </View>
);

/** Proporção da imagem da pasta. */
const FOLDER_RATIO = 777 / 900;

/** Locker: a pasta de vidro sobe e balança em perspectiva; a mesa fica parada. */
export const LockerScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(6600, play);
  // Metade direita do card: a pasta não chega no texto, nem em tela estreita
  const width = Math.min(204, Math.round((useWindowDimensions().width - 24) * 0.48));
  const folderSize = { width, height: Math.round(width * FOLDER_RATIO) };
  return (
    <View pointerEvents="none" style={styles.locker}>
      <Swoosh />
      <Floor id="kc-floor-locker" width={230} height={90} style={styles.lockerFloor} />
      <Layer source={desk} width={248} height={101} style={styles.desk} />
      <Plane>
        <Animated.View
          style={[
            styles.folder,
            folderSize,
            {
              transform: [
                { perspective: 700 },
                { translateY: wave(loop, 0, -7) },
                { rotateX: waveDeg(loop, 0, 4) },
                { rotateY: waveDeg(loop, -6, 8) },
                { rotateZ: waveDeg(loop, -1.2, 1.2) },
              ],
            },
          ]}>
          <Layer source={folder} {...folderSize} />
        </Animated.View>
      </Plane>
    </View>
  );
});

/** Os feixes de luz atrás da pasta. */
const Swoosh = memo(() => (
  <View style={StyleSheet.absoluteFill}>
    <Svg width="100%" height="100%" viewBox="0 0 230 200" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="kc-swoosh" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#F17860" stopOpacity={0} />
          <Stop offset="0.6" stopColor="#FF9A7A" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#FFC2AA" stopOpacity={0.12} />
        </LinearGradient>
        <LinearGradient id="kc-swoosh-soft" x1="0" y1="1" x2="1" y2="0">
          <Stop offset="0" stopColor="#F17860" stopOpacity={0} />
          <Stop offset="1" stopColor="#F17860" stopOpacity={0.2} />
        </LinearGradient>
      </Defs>
      <Path d="M-10 120 C 50 70, 110 40, 175 -6 L 235 -6 L 235 50 C 160 60, 70 90, -10 120 Z" fill="url(#kc-swoosh-soft)" />
      <Path d="M-10 122 C 50 72, 110 40, 175 -4" stroke="url(#kc-swoosh)" strokeWidth={1.6} fill="none" />
      <Path d="M150 210 C 175 150, 205 100, 236 66" stroke="url(#kc-swoosh)" strokeWidth={1.2} fill="none" />
    </Svg>
  </View>
));

/** Tela estreita: o palco dos cards menores encolhe para caber sem cortar as peças do lado. */
function useStageFit(): ViewStyle | undefined {
  return useWindowDimensions().width < 380 ? styles.miniNarrow : undefined;
}

const TEAM = { width: 164, height: 110 };

/** Teams: as três pessoas flutuam e viram um pouco para os lados; a base fica parada. */
export const TeamsScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(7300, play);
  const fit = useStageFit();
  return (
    <View pointerEvents="none" style={styles.mini}>
      <View style={[styles.miniStage, fit]}>
        <Floor id="kc-floor-teams" width={176} height={54} style={styles.miniFloor} />
        <Layer source={teamBase} {...TEAM} style={styles.team} />
        <Plane>
          <Animated.View
            style={[styles.team, TEAM, { transform: [{ perspective: 600 }, { translateY: wave(loop, 0, -4) }, { rotateY: waveDeg(loop, -7, 10) }] }]}>
            <Layer source={team} {...TEAM} />
          </Animated.View>
        </Plane>
      </View>
    </View>
  );
});

const CUBES = { width: 172, height: 98 };

/** Produtos: três cubos, o do meio com a marca; cada um sobe no seu tempo e o grande vira. */
export const ProductsScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(6300, play);
  const fit = useStageFit();
  return (
    <View pointerEvents="none" style={styles.mini}>
      <View style={[styles.miniStage, fit]}>
        <Floor id="kc-floor-products" width={176} height={58} style={styles.miniFloor} />
        {/* Os de trás ficam 2 pontos para dentro: o grande vira e não abre vão entre eles */}
        <Animated.View style={[styles.cubes, CUBES, { transform: [{ translateX: 2 }, { translateY: wave(loop, 0, -3, 0.1) }] }]}>
          <Layer source={cubeLeft} {...CUBES} />
        </Animated.View>
        <Animated.View style={[styles.cubes, CUBES, { transform: [{ translateX: -2 }, { translateY: wave(loop, 0, -3, 0.2) }] }]}>
          <Layer source={cubeRight} {...CUBES} />
        </Animated.View>
        <Plane>
          <Animated.View
            style={[styles.cubes, CUBES, { transform: [{ perspective: 600 }, { translateY: wave(loop, 0, -5) }, { rotateY: waveDeg(loop, -7, 13) }] }]}>
            <Layer source={cubeMain} {...CUBES} />
          </Animated.View>
        </Plane>
      </View>
    </View>
  );
});

const EMPTY_ART = {
  folder: { layers: [folder], width: 138, height: Math.round(138 * FOLDER_RATIO) },
  team: { layers: [teamBase, team], ...TEAM },
  cubes: { layers: [cubeLeft, cubeRight, cubeMain], ...CUBES },
} as const;

/** A peça de uma tela vazia (Locker, Produtos, CRM): flutua devagar sobre a luz coral. */
export const EmptyArt = memo(({ kind }: { kind: keyof typeof EMPTY_ART }) => {
  const loop = useLoop(6600, useMotionAllowed());
  const { layers, width, height } = EMPTY_ART[kind];
  return (
    <View pointerEvents="none" style={[styles.empty, { height: height + 14 }]}>
      <Floor id={`kc-floor-empty-${kind}`} width={200} height={60} style={styles.emptyFloor} />
      <Animated.View style={{ width, height, transform: [{ translateY: wave(loop, 0, -5) }] }}>
        {layers.map((source, i) => (
          <Layer key={i} source={source} width={width} height={height} />
        ))}
      </Animated.View>
    </View>
  );
});

/** A pasta de vidro, pequena e parada (medidor do Locker). */
export const FolderBadge = memo(({ width = 92 }: { width?: number }) => {
  const height = Math.round(width * FOLDER_RATIO);
  return (
    <View pointerEvents="none" style={{ width, height }}>
      <Layer source={folder} width={width} height={height} />
    </View>
  );
});

/** Largura do palco dos cards menores: as peças têm lugar fixo nele, e ele fica no meio do card. */
const STAGE_W = 176;
const STAGE_H = 124;

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
  // Locker: metade direita do card
  locker: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 230 },
  lockerFloor: { right: -20, bottom: -14 },
  desk: { right: -22, bottom: -18 },
  folder: { position: 'absolute', right: 4, bottom: 24 },
  // Teams e Produtos: a parte de baixo do card (um pouco à esquerda, por causa da setinha)
  mini: { position: 'absolute', left: 0, right: 12, bottom: 0, height: STAGE_H, alignItems: 'center' },
  miniStage: { width: STAGE_W, height: STAGE_H },
  miniNarrow: { transform: [{ translateY: 8 }, { scale: 0.86 }] },
  miniFloor: { left: 0, bottom: -4 },
  team: { position: 'absolute', left: 6, bottom: 6 },
  cubes: { position: 'absolute', left: 2, bottom: 8 },
  empty: { width: 200, alignItems: 'center' },
  emptyFloor: { left: 0, bottom: -6 },
});
