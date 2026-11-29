/**
 * O texto de um campo do teclado KEYCON (formulários, tradução) desenhado como um
 * campo de texto de verdade:
 *  - o texto inteiro, quebrando linha normalmente;
 *  - o cursor é uma barrinha POR CIMA do texto: não ocupa espaço, as letras não se
 *    mexem quando ele anda;
 *  - passou da altura do campo: rola com o dedo e acompanha o cursor sozinho (digitando
 *    no fim, o campo desce junto: a linha que está sendo escrita fica sempre à vista);
 *  - toques como no celular: 1 toque põe o cursor; 2 toques seguidos selecionam a
 *    palavra; 3, a frase (ou a linha); 4, o texto todo. A seleção fica destacada.
 *
 * Onde fica o cursor: um texto invisível igual ao começo do texto (até o cursor) mede a
 * última linha (onTextLayout). No navegador (site de testes) não há essa medida: lá o
 * cursor é um "|" fininho entre as letras.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { NativeSyntheticEvent, StyleProp, TextLayoutEventData, TextStyle } from 'react-native';

export interface TextRange {
  start: number;
  end: number;
}

interface Props {
  /** O texto mostrado. */
  text: string;
  /** Posição do cursor no texto (índice de string); undefined = sem cursor (campo inativo). */
  caret?: number;
  /** Trecho selecionado (índices de string); com seleção, o cursor não aparece. */
  selection?: TextRange | null;
  /** Cursor visível agora (pisca). */
  blink?: boolean;
  /** 1 toque numa letra: o cursor vai para `at`. Sem isto, as letras não são tocáveis. */
  onCaretAt?: (at: number) => void;
  /** 2+ toques seguidos: selecionou um trecho (palavra, frase, tudo). */
  onSelect?: (range: TextRange, taps: number) => void;
  /** Linhas visíveis antes de rolar. */
  maxLines: number;
  lineHeight: number;
  textStyle: StyleProp<TextStyle>;
  caretColor: string;
  selectionColor: string;
  testID?: string;
}

const WEB = Platform.OS === 'web';
/** Toques seguidos: até este intervalo (ms) e perto um do outro (letras) contam juntos. */
const MULTI_TAP_MS = 380;
const MULTI_TAP_NEAR = 3;

const isWordChar = (c: string) => /[a-zA-Z0-9À-ÖØ-öø-ÿ_'’-]/.test(c);

/** O trecho para `taps` toques na letra `i`: palavra, frase/linha ou tudo. */
export function rangeForTaps(text: string, at: number, taps: number): TextRange {
  if (taps >= 4 || !text) return { start: 0, end: text.length };
  if (taps === 3) {
    // Frase: até . ! ? ou quebra de linha, dos dois lados
    let start = at;
    while (start > 0 && !/[.!?\n]/.test(text[start - 1])) start--;
    while (start < at && /\s/.test(text[start])) start++;
    let end = at;
    while (end < text.length && !/[.!?\n]/.test(text[end])) end++;
    if (end < text.length && text[end] !== '\n') end++;
    return { start, end: Math.max(end, start) };
  }
  // Palavra (2 toques); tocou num espaço/pontuação: seleciona só ele
  let start = at;
  let end = at;
  if (!isWordChar(text[at] ?? '') && at > 0 && isWordChar(text[at - 1])) start = end = at - 1;
  if (!isWordChar(text[start] ?? '')) return { start, end: Math.min(text.length, start + 1) };
  while (start > 0 && isWordChar(text[start - 1])) start--;
  while (end < text.length && isWordChar(text[end])) end++;
  return { start, end };
}

export function FieldText({
  text,
  caret,
  selection,
  blink = true,
  onCaretAt,
  onSelect,
  maxLines,
  lineHeight,
  textStyle,
  caretColor,
  selectionColor,
  testID,
}: Props) {
  const chars = useMemo(() => Array.from(text), [text]);
  // Índice de string onde começa/termina cada letra (emoji conta como uma)
  const ends = useMemo(() => {
    let at = 0;
    return chars.map(c => (at += c.length));
  }, [chars]);

  // Toques seguidos na mesma região: 1 cursor, 2 palavra, 3 frase, 4 tudo
  const taps = useRef({ at: 0, count: 0, last: 0 });
  const onCaretRef = useRef(onCaretAt);
  onCaretRef.current = onCaretAt;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const textRef = useRef(text);
  textRef.current = text;
  const tap = (i: number) => {
    const now = Date.now();
    const t = taps.current;
    const near = Math.abs(i - t.at) <= MULTI_TAP_NEAR;
    t.count = now - t.last < MULTI_TAP_MS && near ? t.count + 1 : 1;
    t.last = now;
    t.at = i;
    const startOf = i === 0 ? 0 : ends[i - 1];
    if (t.count === 1 || !onSelectRef.current) {
      onCaretRef.current?.(ends[i]);
      return;
    }
    onSelectRef.current(rangeForTaps(textRef.current, startOf, t.count), t.count);
  };
  const tapRef = useRef(tap);
  tapRef.current = tap;

  const sel = selection && selection.end > selection.start ? selection : null;
  const selKey = sel ? `${sel.start}-${sel.end}` : '';
  // As letras só mudam quando o texto (ou a seleção) muda: o cursor piscando não refaz nada
  const letters = useMemo(
    () =>
      onCaretAt
        ? chars.map((c, i) => {
            const from = i === 0 ? 0 : ends[i - 1];
            const picked = !!sel && from >= sel.start && from < sel.end;
            return (
              <Text
                key={i}
                onPress={() => tapRef.current(i)}
                suppressHighlighting
                style={picked ? { backgroundColor: selectionColor } : undefined}>
                {c}
              </Text>
            );
          })
        : text,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chars, ends, !!onCaretAt, selKey, selectionColor],
  );

  const hasCaret = caret !== undefined && !sel;
  const at = caret !== undefined ? Math.max(0, Math.min(caret, text.length)) : 0;
  const atEnd = at >= text.length;

  // ── Onde desenhar a barrinha (medido pelo texto invisível) ──
  const [spot, setSpot] = useState<{ x: number; y: number; h: number } | null>(null);
  const onMeasure = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    const lines = e.nativeEvent.lines;
    const last = lines[lines.length - 1];
    if (!last) return setSpot({ x: 0, y: 0, h: lineHeight });
    setSpot({ x: Math.max(0, last.x + last.width), y: last.y, h: last.height || lineHeight });
  };

  // ── Rolagem: o campo segue o cursor; o dedo rola livre ──
  const scroll = useRef<ScrollView>(null);
  const offset = useRef(0);
  const maxH = maxLines * lineHeight;
  useEffect(() => {
    if (!spot || !hasCaret) return;
    const top = offset.current;
    if (spot.y < top) scroll.current?.scrollTo({ y: spot.y, animated: false });
    else if (spot.y + spot.h > top + maxH) scroll.current?.scrollTo({ y: spot.y + spot.h - maxH, animated: false });
  }, [spot, hasCaret, maxH]);
  // Escrevendo no fim: o texto cresceu, o campo desce junto (a linha nova fica à vista)
  const followEnd = () => {
    if (caret !== undefined && atEnd && !sel) scroll.current?.scrollToEnd({ animated: false });
  };

  const scrollProps = {
    ref: scroll,
    style: { maxHeight: maxH },
    nestedScrollEnabled: true,
    keyboardShouldPersistTaps: 'always' as const,
    showsVerticalScrollIndicator: false,
    scrollEventThrottle: 32,
    onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
    onContentSizeChange: followEnd,
  };

  // Site de testes: sem medida de linhas, o cursor é um "|" fino entre as letras
  if (WEB) {
    const webLetters = Array.isArray(letters) ? letters : chars;
    const cut = hasCaret ? ends.filter(e => e <= at).length : -1;
    return (
      <ScrollView {...scrollProps}>
        <Text testID={testID} style={[textStyle, { lineHeight }]}>
          {cut >= 0 ? (
            <>
              {webLetters.slice(0, cut)}
              <Text style={{ color: blink ? caretColor : 'transparent', fontWeight: '200' }}>|</Text>
              {webLetters.slice(cut)}
            </>
          ) : (
            webLetters
          )}
        </Text>
      </ScrollView>
    );
  }

  return (
    <ScrollView {...scrollProps}>
      <View>
        <Text testID={testID} style={[textStyle, { lineHeight }]}>
          {letters}
        </Text>
        {hasCaret ? (
          <>
            {/* Mede onde termina o texto até o cursor. O "​" do fim faz a medida
                contar espaços e quebras de linha logo antes do cursor */}
            <View style={styles.measure} pointerEvents="none">
              <Text style={[textStyle, { lineHeight }]} onTextLayout={onMeasure}>
                {text.slice(0, at) + '​'}
              </Text>
            </View>
            {spot ? (
              <View
                pointerEvents="none"
                style={[styles.bar, { left: spot.x, top: spot.y + spot.h * 0.12, height: spot.h * 0.76, backgroundColor: blink ? caretColor : 'transparent' }]}
              />
            ) : null}
          </>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Mesmo lugar e largura do texto de verdade, mas invisível (só para medir)
  measure: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  bar: { position: 'absolute', width: 2, borderRadius: 1, marginLeft: -1 },
});
