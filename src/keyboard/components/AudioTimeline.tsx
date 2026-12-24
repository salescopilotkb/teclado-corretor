/**
 * Barra de tempo do áudio, no app e no teclado: mostra onde está e deixa tocar ou arrastar
 * para ouvir o meio ou o fim. Nas listas aparece quando a pessoa toca no ▶; nos formulários
 * (`always`), sempre.
 */
import React, { useMemo, useRef, useState } from 'react';
import { PanResponder, Text, View } from 'react-native';
import { t } from '../../i18n';
import { canSeek } from '../../native/AudioPlayer';
import { playFrom, useAudioPlayback } from '../../native/audioPlayback';
import { makeStyles } from '../theme';

const STEP_MS = 5000;

/** "0:45" ou "1:02:30" em milissegundos; 0 = não é uma duração. */
export function durationMs(text?: string): number {
  if (!text || !/^\d+(:\d{1,2}){1,2}$/.test(text.trim())) return 0;
  return text.trim().split(':').reduce((sum, part) => sum * 60 + Number(part), 0) * 1000;
}

function clock(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function AudioTimeline({ uri, duration, always, testID }: { uri?: string; duration?: string; always?: boolean; testID?: string }) {
  const styles = useStyles();
  const playback = useAudioPlayback(uri);
  const [width, setWidth] = useState(0);
  /** Onde o dedo está (0 a 1), enquanto arrasta. */
  const [drag, setDrag] = useState<number | null>(null);
  const total = playback?.duration || durationMs(duration);

  // O PanResponder nasce uma vez só: lê daqui o que muda
  const bar = useRef<View>(null);
  const now = useRef({ uri, total, width });
  now.current = { uri, total, width };
  const responder = useMemo(() => {
    let startX = 0;
    // Site de testes: o celular desenhado aparece encolhido, e o toque vem no tamanho da página
    let scale = 1;
    let at = 0;
    const move = (x: number) => {
      const w = now.current.width;
      at = w > 0 ? Math.min(1, Math.max(0, x / w)) : 0;
      setDrag(at);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => now.current.total > 0,
      onMoveShouldSetPanResponder: () => now.current.total > 0,
      // A lista não rola nem o cartão levanta enquanto o dedo está na barra
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        const rect = (bar.current as unknown as { getBoundingClientRect?: () => { width: number } } | null)?.getBoundingClientRect?.();
        scale = rect && rect.width > 0 ? now.current.width / rect.width : 1;
        startX = e.nativeEvent.locationX;
        move(startX * scale);
      },
      onPanResponderMove: (_e, g) => move((startX + g.dx) * scale),
      onPanResponderRelease: () => {
        setDrag(null);
        const { uri: u, total: d } = now.current;
        if (u) playFrom(u, at * d, d).catch(() => {});
      },
      onPanResponderTerminate: () => setDrag(null),
    });
  }, []);

  if (!canSeek || !uri || (!playback && !always)) return null;

  const position = drag !== null ? drag * total : playback?.position ?? 0;
  const pct = total ? Math.min(100, (position / total) * 100) : 0;
  const step = (by: number) => total && playFrom(uri, position + by, total).catch(() => {});
  return (
    <View style={styles.row} testID={testID}>
      <Text style={styles.time}>{clock(position)}</Text>
      <View
        ref={bar}
        {...responder.panHandlers}
        style={styles.touch}
        onLayout={e => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t('Posição do áudio')}
        accessibilityValue={{ text: `${clock(position)} / ${clock(total)}` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={e => step(e.nativeEvent.actionName === 'increment' ? STEP_MS : -STEP_MS)}>
        {/* Sem toque próprio: a posição do dedo é medida sempre na barra inteira */}
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, { width: `${pct}%` }]} />
        </View>
        <View pointerEvents="none" style={[styles.knob, drag !== null && styles.knobOn, { left: `${pct}%` }]} />
      </View>
      <Text style={[styles.time, styles.timeEnd]}>{total ? clock(total) : '--:--'}</Text>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'stretch' },
  time: { minWidth: 34, fontSize: 12, fontWeight: '500', color: colors.textMuted, fontVariant: ['tabular-nums'] },
  timeEnd: { textAlign: 'right' },
  // Alta para o dedo acertar; a linha é fina
  touch: { flex: 1, height: 36, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.surfaceActive, overflow: 'hidden' },
  fill: { height: 4, backgroundColor: colors.primary },
  knob: { position: 'absolute', top: 11, width: 14, height: 14, marginLeft: -7, borderRadius: 7, backgroundColor: colors.primary },
  knobOn: { transform: [{ scale: 1.4 }] },
}));
