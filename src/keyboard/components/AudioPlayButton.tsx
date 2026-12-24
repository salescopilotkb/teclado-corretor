/**
 * ▶ Ouvir / ❚❚ Pausar o áudio de um atalho, no app e no teclado: antes de salvar
 * (conferir se a gravação ficou boa) e na lista (saber qual áudio é qual).
 * Tocar outro áudio para o que estava tocando. A barra de tempo é o AudioTimeline.
 */
import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from '../../i18n';
import { canPlay } from '../../native/AudioPlayer';
import { releaseAudio, toggleAudio, useAudioPlayback } from '../../native/audioPlayback';
import { makeStyles, radius, spacing, useColors } from '../theme';
import { durationMs } from './AudioTimeline';

export function AudioPlayButton({ uri, duration, label, testID, compact }: { uri?: string; duration?: string; label?: boolean; testID?: string; compact?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const playback = useAudioPlayback(uri);
  const playing = !!playback?.playing;
  const failed = !!playback?.failed;

  // Saiu da tela (ou trocou de áudio) tocando: para
  useEffect(() => () => {
    if (uri) releaseAudio(uri);
  }, [uri]);

  if (!canPlay || !uri) return null;

  const a11y = playing ? t('Pausar o áudio') : t('Ouvir o áudio');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: playing }}
      hitSlop={6}
      onPress={() => toggleAudio(uri, durationMs(duration))}
      style={({ pressed }) => [styles.btn, compact && styles.btnCompact, playing && styles.btnOn, pressed && { opacity: 0.7 }]}>
      {/* ▶ ou ❚❚ desenhados (sem depender de um ícone a mais) */}
      {playing ? (
        <View style={styles.pause}>
          <View style={[styles.pauseBar, { backgroundColor: colors.onPrimary }]} />
          <View style={[styles.pauseBar, { backgroundColor: colors.onPrimary }]} />
        </View>
      ) : <View style={[styles.play, { borderLeftColor: colors.primaryText }]} />}
      {label ? (
        <Text style={[styles.text, playing && styles.textOn]} numberOfLines={1}>
          {failed ? t('Não tocou') : playing ? t('Pausar') : t('Ouvir')}
        </Text>
      ) : null}
    </Pressable>
  );
}

const useStyles = makeStyles(colors => ({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minWidth: 36,
    minHeight: 36,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  btnCompact: { minWidth: 32, minHeight: 32, paddingHorizontal: 6 },
  btnOn: { backgroundColor: colors.primary },
  play: {
    width: 0,
    height: 0,
    marginLeft: 3,
    borderTopWidth: 7,
    borderBottomWidth: 7,
    borderLeftWidth: 11,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
  },
  pause: { flexDirection: 'row', gap: 3 },
  pauseBar: { width: 4, height: 13, borderRadius: 1 },
  text: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  textOn: { color: colors.onPrimary },
}));
