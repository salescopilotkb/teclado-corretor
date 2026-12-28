/**
 * Horário em rodinhas, como no iPhone: gira a hora e os minutos (de 1 em 1) e o do meio
 * vale. As duas dão a volta (59 → 00). Usado na Agenda do app e do teclado, e no aviso
 * personalizado. Nos Estados Unidos, 12 horas com a rodinha AM/PM: passar das 12 vira
 * AM/PM sozinho, como no iPhone. O valor é sempre "HH:MM" em 24 horas. Cada rodinha desenha só os números perto do meio.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import type { GestureResponderEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';
import { t } from '../../i18n';
import { formatClock, uses12h } from '../../i18n/clock';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { glassBorder, makeStyles, radius, spacing } from '../theme';
import { ChoiceRow } from './KeyboardForm';

const ROW = 38;
/** Números desenhados para cada lado do meio, e de quantos em quantos a janela anda. */
const WINDOW = 14;
const STEP = 6;
/** Parou de girar: acerta no número (na web não há encaixe) e avisa. */
const IDLE_MS = 110;

const pad = (n: number) => String(n).padStart(2, '0');
const hour12 = (h: number) => String(h % 12 || 12);
const period = (p: number) => (p ? 'PM' : 'AM');

/** No navegador, a roda do mouse, o dedo e o teclado giram sem avisar o começo (onScrollBeginDrag). */
const webMoves = (byPerson: { current: boolean }): object => {
  if (Platform.OS !== 'web') return {};
  const mark = () => {
    byPerson.current = true;
  };
  return { onWheel: mark, onTouchStart: mark, onKeyDown: mark };
};

function WheelColumn({
  count,
  loops,
  value,
  rows,
  label,
  testID,
  text = pad,
  onChange,
}: {
  count: number;
  loops: number;
  value: number;
  rows: number;
  label: string;
  testID: string;
  /** Como o número aparece. */
  text?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  const styles = useStyles();
  const total = count * loops;
  const [start] = useState(() => Math.floor(loops / 2) * count + value);
  const scroll = useRef<ScrollView>(null);
  const y = useRef(new Animated.Value(start * ROW)).current;
  const index = useRef(start);
  const offset = useRef(start * ROW);
  const dragging = useRef(false);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [near, setNear] = useState(() => Math.round(start / STEP) * STEP);
  const change = useRef(onChange);
  change.current = onChange;
  const wanted = useRef(value);
  wanted.current = value;
  /**
   * Quem move a rodinha: a pessoa ou o código (abrir na hora certa, acertar no número, seguir
   * o AM/PM). Só o movimento da pessoa muda o horário. Sem isto, a posição que o código manda
   * volta como se fosse um toque, e a hora e o AM/PM ficam corrigindo um ao outro sem parar.
   */
  const byPerson = useRef(false);
  /** O que esta rodinha já avisou e ainda vai voltar em `value`: não é mudança de fora. */
  const sent = useRef<number[]>([]);

  const place = useCallback((i: number, animated: boolean) => {
    byPerson.current = false;
    scroll.current?.scrollTo({ y: i * ROW, animated });
  }, []);
  /** A pessoa tocou num número (ou pediu o próximo pelo leitor de tela). */
  const pick = useCallback((i: number) => {
    byPerson.current = true;
    scroll.current?.scrollTo({ y: i * ROW, animated: true });
  }, []);
  /** Leva a rodinha ao valor de fora, pelo caminho dentro da mesma volta. */
  const follow = useCallback(
    (to: number) => {
      sent.current = [];
      index.current += to - (index.current % count);
      setNear(Math.round(index.current / STEP) * STEP);
      place(index.current, false);
    },
    [count, place],
  );

  const settle = useCallback(() => {
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => {
      if (dragging.current) return;
      sent.current = [];
      if (index.current % count !== wanted.current) follow(wanted.current);
      else if (Math.abs(offset.current - index.current * ROW) > 1) place(index.current, true);
    }, IDLE_MS);
  }, [count, follow, place]);
  useEffect(() => () => {
    if (idle.current) clearTimeout(idle.current);
  }, []);

  const onScroll = useMemo(
    () =>
      Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
        useNativeDriver: Platform.OS !== 'web',
        listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
          offset.current = e.nativeEvent.contentOffset.y;
          const i = Math.max(0, Math.min(total - 1, Math.round(offset.current / ROW)));
          if (i !== index.current && byPerson.current) {
            index.current = i;
            KeyboardBridge.hapticTick?.();
            setNear(Math.round(i / STEP) * STEP);
            sent.current.push(i % count);
            change.current(i % count);
          }
          settle();
        },
      }),
    [count, settle, total, y],
  );

  // O valor mudou por fora: a rodinha vai até ele. O que ela mesma avisou só está voltando
  useEffect(() => {
    const own = sent.current.indexOf(value);
    if (own >= 0) sent.current.splice(0, own + 1);
    else if (index.current % count !== value) follow(value);
  }, [count, follow, value]);

  const numbers = [];
  for (let i = Math.max(0, near - WINDOW); i <= Math.min(total - 1, near + WINDOW); i++) numbers.push(i);

  return (
    <View
      testID={testID}
      style={styles.column}
      accessible={Platform.OS !== 'web'}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityValue={{ text: text(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={e => pick(index.current + (e.nativeEvent.actionName === 'increment' ? 1 : -1))}
      {...webMoves(byPerson)}>
      <Animated.ScrollView
        ref={scroll as never}
        style={{ height: rows * ROW }}
        contentContainerStyle={{ height: (total + rows - 1) * ROW }}
        contentOffset={{ x: 0, y: start * ROW }}
        onLayout={() => !dragging.current && place(index.current, false)}
        onScroll={onScroll}
        onScrollBeginDrag={() => {
          dragging.current = true;
          byPerson.current = true;
        }}
        onScrollEndDrag={() => {
          dragging.current = false;
          settle();
        }}
        scrollEventThrottle={16}
        snapToInterval={ROW}
        decelerationRate={Platform.OS === 'android' ? 0.97 : 'fast'}
        showsVerticalScrollIndicator={false}
        overScrollMode="never"
        nestedScrollEnabled
        scrollsToTop={false}
        keyboardShouldPersistTaps="always">
        {numbers.map(i => (
          <WheelNumber key={i} i={i} top={(i + (rows - 1) / 2) * ROW} text={text(i % count)} y={y} onPress={pick} />
        ))}
      </Animated.ScrollView>
    </View>
  );
}

const WheelNumber = memo(({ i, top, text, y, onPress }: { i: number; top: number; text: string; y: Animated.Value; onPress: (i: number) => void }) => {
  const styles = useStyles();
  const look = useMemo(() => {
    const inputRange = [-2, -1, 0, 1, 2].map(n => (i + n) * ROW);
    const at = <T extends number | string>(outputRange: T[]) => y.interpolate({ inputRange, outputRange: outputRange as number[], extrapolate: 'clamp' });
    return {
      opacity: at([0.22, 0.45, 1, 0.45, 0.22]),
      transform: [{ perspective: 600 }, { rotateX: at(['-50deg', '-26deg', '0deg', '26deg', '50deg']) }, { scale: at([0.8, 0.9, 1.08, 0.9, 0.8]) }],
    };
  }, [i, y]);
  return (
    <Animated.View style={[styles.number, { top }, look]}>
      <Pressable style={styles.numberHit} onPress={() => onPress(i)}>
        <Text style={styles.numberText}>{text}</Text>
      </Pressable>
    </Animated.View>
  );
});

/**
 * Uma rodinha ainda girando e o dedo já na outra: sem isto, o movimento da primeira faz a
 * página inteira (o ScrollView de fora) tomar o toque, e quem anda é a página.
 */
const KEEP_FINGER = {
  onScrollShouldSetResponder: (e: GestureResponderEvent) => {
    e.stopPropagation();
    return false;
  },
};

/** Só as rodinhas. value = "HH:MM". */
export function TimeWheel({ value, onChange, rows = 3, onCard }: { value: string; onChange: (time: string) => void; rows?: 3 | 5; onCard?: boolean }) {
  const styles = useStyles();
  const [hour, minute] = value.split(':').map(Number);
  const ampm = uses12h();
  // As duas podem girar juntas: cada uma parte do último valor, não do que está na tela
  const now = useRef({ hour, minute });
  now.current = { hour, minute };
  const set = (part: Partial<{ hour: number; minute: number }>) => {
    now.current = { ...now.current, ...part };
    onChange(`${pad(now.current.hour)}:${pad(now.current.minute)}`);
  };
  return (
    <View style={[styles.wheel, onCard && styles.wheelOnCard]} {...KEEP_FINGER}>
      <View pointerEvents="none" style={[styles.middle, { top: ((rows - 1) / 2) * ROW + spacing.xs }]} />
      <WheelColumn testID="time-hour" label={t('Hora')} count={24} loops={21} rows={rows} value={hour || 0} text={ampm ? hour12 : pad} onChange={h => set({ hour: h })} />
      <Text style={styles.colon}>:</Text>
      <WheelColumn testID="time-minute" label={t('Minutos')} count={60} loops={9} rows={rows} value={minute || 0} onChange={m => set({ minute: m })} />
      {ampm ? (
        <WheelColumn testID="time-period" label="AM / PM" count={2} loops={1} rows={rows} value={hour < 12 ? 0 : 1} text={period} onChange={p => set({ hour: (now.current.hour % 12) + p * 12 })} />
      ) : null}
    </View>
  );
}

/** Horário do compromisso: o dia todo ('') ou uma hora exata, escolhida nas rodinhas. */
export function TimeField({ value, onChange, start, rows, onCard }: { value: string; onChange: (time: string) => void; /** Onde as rodinhas começam. */ start: () => string; rows?: 3 | 5; onCard?: boolean }) {
  const styles = useStyles();
  // Voltou do "Dia todo": continua na hora que estava
  const last = useRef(value);
  if (value) last.current = value;
  return (
    <View style={styles.field}>
      <ChoiceRow
        onCard={onCard}
        options={[
          { value: 'all', label: t('Dia todo') },
          { value: 'time', label: value ? t('Horário: {time}', { time: formatClock(value) }) : t('Escolher horário') },
        ]}
        value={value ? 'time' : 'all'}
        onChange={v => onChange(v === 'all' ? '' : value || last.current || start())}
      />
      {value ? <TimeWheel value={value} onChange={onChange} rows={rows} onCard={onCard} /> : null}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  field: { gap: spacing.sm },
  wheel: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    overflow: 'hidden',
  },
  wheelOnCard: { backgroundColor: colors.surfaceAlt, ...glassBorder(colors) },
  /** A faixa do meio: o que está nela é o horário escolhido. */
  middle: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    height: ROW,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  column: { width: 92 },
  number: { position: 'absolute', left: 0, right: 0, height: ROW },
  numberHit: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  numberText: { fontSize: 23, fontWeight: '600', color: colors.text, fontVariant: ['tabular-nums'] },
  colon: { fontSize: 23, fontWeight: '600', color: colors.text, marginBottom: 3 },
}));
