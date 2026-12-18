/**
 * FitImage — a foto inteira, no formato em que foi enviada (nada cortado).
 * ---------------------------------------------------------------------------
 * `shape` (o padrão nas fotos grandes): a caixa toma a proporção da foto
 * (largura da caixa, altura que a foto pedir, entre MIN e MAX). Nas miniaturas
 * de tamanho fixo (grade, lista) a foto vai "contain" dentro da caixa, com o
 * fundo da caixa em volta.
 */
import React, { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import type { ImageStyle, StyleProp } from 'react-native';

/** Proporções já medidas (largura / altura), por link. */
const aspects = new Map<string, number>();

/** Fotos muito altas ou muito largas: a caixa para aqui (a foto segue inteira dentro). */
const MIN_ASPECT = 0.6;
const MAX_ASPECT = 2.4;

/** A proporção (largura / altura) da foto, quando já se sabe. */
export function useImageAspect(uri?: string | null): number | null {
  const [aspect, setAspect] = useState<number | null>(uri ? aspects.get(uri) ?? null : null);
  useEffect(() => {
    if (!uri) return;
    const known = aspects.get(uri);
    if (known) {
      setAspect(known);
      return;
    }
    let alive = true;
    Image.getSize(
      uri,
      (w, h) => {
        if (!w || !h) return;
        aspects.set(uri, w / h);
        if (alive) setAspect(w / h);
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [uri]);
  return aspect;
}

interface Props {
  uri: string;
  /** A caixa (largura, cantos, fundo). Com `shape`, a altura vira a da foto. */
  style: StyleProp<ImageStyle>;
  /** true: a caixa toma o formato da foto. false: a foto cabe inteira na caixa. */
  shape?: boolean;
}

export function FitImage({ uri, style, shape = false }: Props) {
  const aspect = useImageAspect(shape ? uri : null);
  if (!shape) return <Image resizeMethod="resize" source={{ uri }} style={style} resizeMode="contain" />;
  const ratio = aspect ? Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, aspect)) : undefined;
  // A altura sai do estilo quando a proporção é conhecida. "height: undefined" numa lista de
  // estilos não apaga a altura de antes (React Native ignora o undefined): com altura fixa e
  // aspectRatio juntos, o Android alargava a caixa para fora do card.
  const { height, ...rest } = (StyleSheet.flatten(style) ?? {}) as ImageStyle;
  return (
    <View style={[rest as object, ratio ? { aspectRatio: ratio } : { height }, styles.clip]}>
      <Image resizeMethod="resize" source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
