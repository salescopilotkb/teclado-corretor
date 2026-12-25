/**
 * Fundo do teclado do iPhone no escuro: ele é quase preto e, na parte de baixo, chega na cor
 * da faixa do globo e do microfone, que é do sistema e não muda. Sem isto aparecia uma
 * emenda entre os dois.
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * Altura fixa, presa embaixo. Do tamanho do teclado não dava: ele abre com uma altura e
 * muda logo em seguida, e o desenho ficava com a primeira.
 */
const HEIGHT = 170;
/** Passa da largura de qualquer iPhone, também deitado (o que sobra é cortado). */
const WIDTH = 1100;

export const KeyboardBackdrop = memo(({ top, bottom }: { top: string; bottom: string }) => (
  <View pointerEvents="none" style={styles.area}>
    <Svg width={WIDTH} height={HEIGHT}>
      <Defs>
        <LinearGradient id="kb-backdrop" x1="0" y1="0" x2="0" y2="1">
          <Stop offset={0} stopColor={top} />
          <Stop offset={1} stopColor={bottom} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={WIDTH} height={HEIGHT} fill="url(#kb-backdrop)" />
    </Svg>
  </View>
));

const styles = StyleSheet.create({
  area: { position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT, overflow: 'hidden' },
});
