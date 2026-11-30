/**
 * O texto de um campo do teclado KEYCON (formulários, tradução) desenhado como um
 * campo de texto de verdade:
 *  - o texto inteiro, quebrando linha normalmente;
 *  - o cursor é uma barrinha POR CIMA do texto: não ocupa espaço, as letras não se
 *    mexem quando ele anda;
 *  - passou da altura do campo: rola com o dedo e acompanha o cursor sozinho (digitando
 *    no fim, o campo desce junto: a linha que está sendo escrita fica sempre à vista);
 *  - toques como no celular: 1 toque põe o cursor EXATAMENTE onde o dedo tocou (entre
 *    as duas letras mais próximas); 2 toques seguidos selecionam a palavra; 3, a frase
 *    (ou a linha); 4, o texto todo. A seleção fica destacada.
 *
 * Onde o dedo tocou: as linhas do texto (onTextLayout) dizem em que linha e onde ela
 * começa; a largura de cada letra (medida uma vez num texto invisível) diz entre quais
 * letras. Antes cada letra era um pedaço tocável do texto, mas o Android junta pedaços
 * iguais e errava a letra tocada — o cursor ia parar em outro lugar.
 *
 * Onde fica o cursor: um texto invisível igual ao começo do texto (até o cursor) mede a
 * última linha (onTextLayout). No navegador (site de testes) não há essas medidas: lá o
 * cursor é um "|" fininho entre as letras e cada letra é tocável.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { indexAtPoint } from '../typing/tapPosition';
import type { Line } from '../typing/tapPosition';
import type { GestureResponderEvent, NativeSyntheticEvent, StyleProp, TextLayoutEventData, TextStyle } from 'react-native';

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
  /** 1 toque no texto: o cursor vai para `at`. Sem isto, o texto não é tocável. */
  onCaretAt?: (at: number) => void;
  /** 2+ toques seguidos: selecionou um trecho (palavra, frase, tudo). */
  onSelect?: (range: TextRange, taps: number) => void;
  /** Começo de cada linha como aparece no campo (para o cursor subir e descer). */
  onLines?: (starts: number[]) => void;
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
  onLines,
  maxLines,
  lineHeight,
  textStyle,
  caretColor,
  selectionColor,
  testID,
}: Props) {
  const chars = useMemo(() => Array.from(text), [text]);
  // Índice de string onde termina cada letra (emoji conta como uma)
  const ends = useMemo(() => {
    let at = 0;
    return chars.map(c => (at += c.length));
  }, [chars]);

  const onCaretRef = useRef(onCaretAt);
  onCaretRef.current = onCaretAt;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onLinesRef = useRef(onLines);
  onLinesRef.current = onLines;
  const textRef = useRef(text);
  textRef.current = text;

  // Toques seguidos no mesmo lugar: 1 cursor, 2 palavra, 3 frase, 4 tudo.
  // `at` é a posição no texto (entre duas letras) mais perto do dedo.
  const taps = useRef({ at: 0, count: 0, last: 0 });
  const tapIndex = (at: number) => {
    const now = Date.now();
    const t = taps.current;
    const near = Math.abs(at - t.at) <= MULTI_TAP_NEAR;
    t.count = now - t.last < MULTI_TAP_MS && near ? t.count + 1 : 1;
    t.last = now;
    t.at = at;
    if (t.count === 1 || !onSelectRef.current) {
      onCaretRef.current?.(at);
      return;
    }
    onSelectRef.current(rangeForTaps(textRef.current, at, t.count), t.count);
  };
  const tapRef = useRef(tapIndex);
  tapRef.current = tapIndex;

  // ── As linhas do texto como aparecem no campo ──
  const lines = useRef<Line[]>([]);
  const onTextLines = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    let at = 0;
    lines.current = e.nativeEvent.lines.map(l => {
      const line = { start: at, text: l.text, x: l.x, y: l.y, height: l.height || lineHeight };
      at += l.text.length;
      return line;
    });
    onLinesRef.current?.(lines.current.map(l => l.start));
  };

  // ── Largura de cada letra (medida uma vez, num texto invisível) ──
  const widths = useRef(new Map<string, number>());
  const [measured, setMeasured] = useState(0);
  const missing = useMemo(
    () => (WEB ? [] : [...new Set(chars)].filter(c => c !== '\n' && !widths.current.has(c))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [chars, measured],
  );
  const missingRef = useRef(missing);
  missingRef.current = missing;
  const onWidths = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    const list = missingRef.current;
    const ls = e.nativeEvent.lines;
    if (!list.length || ls.length !== list.length + 1) return;
    // Cada letra entre dois "x": a largura dela é a linha menos a de "xx"
    const base = ls[0].width;
    list.forEach((c, i) => widths.current.set(c, Math.max(0, ls[i + 1].width - base)));
    setMeasured(m => m + 1);
  };
  const fontSize = (StyleSheet.flatten(textStyle)?.fontSize as number | undefined) ?? 15;
  const widthOf = (c: string) => widths.current.get(c) ?? fontSize * 0.55;

  const onTextPress = (e: GestureResponderEvent) => {
    const { locationX, locationY } = e.nativeEvent;
    tapRef.current(indexAtPoint(lines.current, locationX, locationY, widthOf, textRef.current.length));
  };

  const sel = selection && selection.end > selection.start ? selection : null;
  const hasCaret = caret !== undefined && !sel;
  const at = caret !== undefined ? Math.max(0, Math.min(caret, text.length)) : 0;
  const atEnd = at >= text.length;

  // ── Onde desenhar a barrinha (medido pelo texto invisível) ──
  const [spot, setSpot] = useState<{ x: number; y: number; h: number } | null>(null);
  const onMeasure = (e: NativeSyntheticEvent<TextLayoutEventData>) => {
    const ls = e.nativeEvent.lines;
    const last = ls[ls.length - 1];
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

  // Site de testes: sem medida de linhas, cada letra é tocável e o cursor é um "|" fino
  if (WEB) {
    const webLetters = onCaretAt
      ? chars.map((c, i) => {
          const from = i === 0 ? 0 : ends[i - 1];
          const picked = !!sel && from >= sel.start && from < sel.end;
          return (
            <Text key={i} onPress={() => tapRef.current(ends[i])} style={picked ? { backgroundColor: selectionColor } : undefined}>
              {c}
            </Text>
          );
        })
      : chars;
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

  // O texto num bloco só; o trecho selecionado, destacado
  const body = (
    <Text testID={testID} style={[textStyle, { lineHeight }]} onTextLayout={onTextLines}>
      {sel ? (
        <>
          {text.slice(0, sel.start)}
          <Text style={{ backgroundColor: selectionColor }}>{text.slice(sel.start, sel.end)}</Text>
          {text.slice(sel.end)}
        </>
      ) : (
        text
      )}
    </Text>
  );

  return (
    <ScrollView {...scrollProps}>
      <View>
        {onCaretAt ? <Pressable onPress={onTextPress}>{body}</Pressable> : body}
        {missing.length ? (
          // Mede a largura das letras novas (uma vez cada)
          <View style={styles.measureWide} pointerEvents="none">
            <Text style={[textStyle, { lineHeight }]} onTextLayout={onWidths}>
              {['xx', ...missing.map(c => `x${c}x`)].join('\n')}
            </Text>
          </View>
        ) : null}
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
  // Largura das letras: uma por linha, sem quebrar
  measureWide: { position: 'absolute', left: 0, top: 0, width: 4000, opacity: 0 },
  bar: { position: 'absolute', width: 2, borderRadius: 1, marginLeft: -1 },
});
