/**
 * Fundo do teclado do iPhone no escuro: ele é quase preto e, na parte de baixo, chega na cor
 * da faixa do globo e do microfone, que é do sistema e não muda. Sem isto aparecia uma
 * emenda entre os dois.
 *
 * Em cima é a mesma coisa: o WhatsApp desenha um painel atrás do teclado, com 17 pontos à
 * mostra e a cor dessa faixa. O fundo começa nela e escurece, senão o painel parecia uma
 * barrinha sobrando (ele também está lá com o teclado da Apple, que é da mesma cor).
 */
import React, { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

/**
 * Altura fixa, presa embaixo. Do tamanho do teclado não dava: ele abre com uma altura e
 * muda logo em seguida, e o desenho ficava com a primeira.
 */
const HEIGHT = 170;
/** O escurecer em cima, preso no alto do teclado. */
const TOP_HEIGHT = 72;
/** Passa da largura de qualquer iPhone, também deitado (o que sobra é cortado). */
const WIDTH = 1100;

export const KeyboardBackdrop = memo(({ top, bottom }: { top: string; bottom: string }) => (
  <>
  <View pointerEvents="none" style={styles.topArea}>
    <Svg width={WIDTH} height={TOP_HEIGHT}>
      <Defs>
        <LinearGradient id="kb-backdrop-top" x1="0" y1="0" x2="0" y2="1">
          <Stop offset={0} stopColor={bottom} />
          <Stop offset={0.12} stopColor={bottom} />
          <Stop offset={1} stopColor={top} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={WIDTH} height={TOP_HEIGHT} fill="url(#kb-backdrop-top)" />
    </Svg>
  </View>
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
  </>
));

const styles = StyleSheet.create({
  topArea: { position: 'absolute', left: 0, right: 0, top: 0, height: TOP_HEIGHT, overflow: 'hidden' },
  area: { position: 'absolute', left: 0, right: 0, bottom: 0, height: HEIGHT, overflow: 'hidden' },
});
