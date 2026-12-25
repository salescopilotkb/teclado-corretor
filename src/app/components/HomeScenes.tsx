/**
 * Peças 3D dos cards do Início (pasta do Locker, equipe do Teams, cubos dos Produtos).
 *
 * As peças são imagens prontas, com fundo transparente (scripts/home-art), e aqui só se mexem:
 * posição e giro, na parte nativa. Nada é redesenhado a cada quadro, então a rolagem continua
 * leve. Os cubos giram de verdade: são 40 desenhos do giro, numa folha só. Só o app usa isto;
 * o teclado não carrega estas imagens.
 */
import React, { memo } from 'react';
import { Animated, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, Ellipse, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';
import { frames, useLoop, wave, waveDeg } from '../hooks/useMotion';
import desk from '../../assets/home/mesa.png';
import back from '../../assets/home/pasta-tras.png';
import front from '../../assets/home/pasta-frente.png';
import sheet1 from '../../assets/home/folha1.png';
import sheet2 from '../../assets/home/folha2.png';
import sheet3 from '../../assets/home/folha3.png';
import stage from '../../assets/home/palco.png';
import person from '../../assets/home/pessoa.png';
import cubeK from '../../assets/home/cubo-k.png';
import cube from '../../assets/home/cubo.png';

/** Número no app (Metro), endereço na versão de teste do navegador. */
type Art = string | number;

const ART = { desk, back, front, sheets: [sheet3, sheet2, sheet1], stage, person, cubeK, cube };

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

const FOLDER_W = 200;
const FOLDER_H = 190;

/** Locker: a pasta sobe e balança, e as folhas de vidro sobem cada uma no seu tempo. */
export const LockerScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(6600, play);
  return (
    <View pointerEvents="none" style={styles.locker}>
      <Swoosh />
      <Floor id="kc-floor-locker" width={230} height={90} style={styles.lockerFloor} />
      <Layer source={ART.desk} width={248} height={101} style={styles.desk} />
      <Animated.View
        style={[
          styles.folder,
          {
            transform: [
              { perspective: 700 },
              { translateY: wave(loop, 0, -7) },
              { rotateX: waveDeg(loop, 0, 4) },
              { rotateY: waveDeg(loop, -6, 8) },
              { rotateZ: waveDeg(loop, -1.5, 1.5) },
            ],
          },
        ]}>
        <Layer source={ART.back} width={FOLDER_W} height={FOLDER_H} style={styles.sheet} />
        {ART.sheets.map((source, i) => (
          <Animated.View
            key={i}
            style={[styles.sheet, { transform: [{ translateX: wave(loop, 1.5 - i * 0.4, -1.5 + i * 0.4) }, { translateY: wave(loop, 0, -4, 0.17 - i * 0.08) }] }]}>
            <Layer source={source} width={FOLDER_W} height={FOLDER_H} />
          </Animated.View>
        ))}
        <Layer source={ART.front} width={FOLDER_W} height={FOLDER_H} style={styles.sheet} />
      </Animated.View>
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

/** Teams: as três pessoas flutuam e giram um pouco em volta da do meio; a base fica parada. */
export const TeamsScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(7300, play);
  const fit = useStageFit();
  return (
    <View pointerEvents="none" style={styles.mini}>
      <View style={[styles.miniStage, fit]}>
        <Floor id="kc-floor-teams" width={170} height={54} style={styles.miniFloor} />
        <Layer source={ART.stage} width={164} height={61} style={styles.stage} />
        <Animated.View style={[styles.sideLeft, { transform: [{ translateY: wave(loop, 0, -3) }, { translateX: wave(loop, 2, -2.6) }, { scale: wave(loop, 0.98, 1.03) }] }]}>
          <Layer source={ART.person} width={54} height={69} />
        </Animated.View>
        <Animated.View style={[styles.sideRight, { transform: [{ translateY: wave(loop, 0, -3) }, { translateX: wave(loop, 1.8, -2.6) }, { scale: wave(loop, 1.02, 0.97) }] }]}>
          <Layer source={ART.person} width={54} height={69} />
        </Animated.View>
        <Animated.View style={[styles.center, { transform: [{ translateY: wave(loop, 0, -4) }, { translateX: wave(loop, -1.5, 2) }] }]}>
          <Layer source={ART.person} width={74} height={95} />
        </Animated.View>
      </View>
    </View>
  );
});

const CUBE_FRAMES = 40;
const CUBE_COLUMNS = 8;

/** Um cubo girando: a janela mostra um desenho da folha de cada vez. */
function Cube({ source, size, loop, style }: { source: Art; size: number; loop: Animated.Value; style?: StyleProp<ViewStyle> }) {
  const [move] = React.useState(() => [
    { translateX: frames(loop, CUBE_FRAMES, i => -(i % CUBE_COLUMNS) * size) },
    { translateY: frames(loop, CUBE_FRAMES, i => -Math.floor(i / CUBE_COLUMNS) * size) },
  ]);
  return (
    <View style={[styles.cube, { width: size, height: size }, style]}>
      <Animated.View style={{ transform: move }}>
        <Image
          source={artSource(source)}
          style={{ width: size * CUBE_COLUMNS, height: (size * CUBE_FRAMES) / CUBE_COLUMNS }}
          resizeMode="stretch"
          fadeDuration={0}
          accessible={false}
        />
      </Animated.View>
    </View>
  );
}

/** Produtos: três cubos, o do meio com a marca; sobem e giram, os de trás um pouco menos. */
export const ProductsScene = memo(({ play }: SceneProps) => {
  const loop = useLoop(6300, play);
  const fit = useStageFit();
  return (
    <View pointerEvents="none" style={styles.mini}>
      <View style={[styles.miniStage, fit]}>
        <Floor id="kc-floor-products" width={176} height={58} style={styles.miniFloor} />
        <Animated.View style={[styles.cubeLeft, { transform: [{ translateY: wave(loop, 0, -3, 0.08) }] }]}>
          <Cube source={ART.cube} size={52} loop={loop} />
        </Animated.View>
        <Animated.View style={[styles.cubeRight, { transform: [{ translateY: wave(loop, 0, -3, 0.16) }] }]}>
          <Cube source={ART.cube} size={56} loop={loop} />
        </Animated.View>
        <Animated.View style={[styles.cubeMain, { transform: [{ translateY: wave(loop, 0, -5) }] }]}>
          <Cube source={ART.cubeK} size={104} loop={loop} />
        </Animated.View>
      </View>
    </View>
  );
});

/** Largura do palco dos cards menores: as peças têm lugar fixo nele, e ele fica no meio do card. */
const STAGE_W = 176;
const STAGE_H = 124;

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
  sheet: { position: 'absolute', left: 0, top: 0 },
  // Locker: metade direita do card
  locker: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 230 },
  lockerFloor: { right: -20, bottom: -14 },
  desk: { right: -30, bottom: -24 },
  folder: { position: 'absolute', right: 2, bottom: 6, width: FOLDER_W, height: FOLDER_H },
  // Teams e Produtos: a parte de baixo do card (um pouco à esquerda, por causa da setinha)
  mini: { position: 'absolute', left: 0, right: 12, bottom: 0, height: STAGE_H, alignItems: 'center' },
  miniStage: { width: STAGE_W, height: STAGE_H },
  miniNarrow: { transform: [{ translateY: 8 }, { scale: 0.86 }] },
  miniFloor: { left: 0, bottom: -4 },
  stage: { left: 6, bottom: 2 },
  sideLeft: { position: 'absolute', left: 13, bottom: 28, width: 54, height: 69 },
  sideRight: { position: 'absolute', right: 13, bottom: 28, width: 54, height: 69 },
  center: { position: 'absolute', left: 51, bottom: 19, width: 74, height: 95 },
  cube: { overflow: 'hidden' },
  cubeLeft: { position: 'absolute', left: 4, bottom: 20 },
  cubeRight: { position: 'absolute', right: 0, bottom: 34 },
  cubeMain: { position: 'absolute', left: 35, bottom: 4 },
});
