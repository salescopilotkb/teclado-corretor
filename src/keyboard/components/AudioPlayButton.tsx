/**
 * ▶ Ouvir / ■ Parar o áudio de um atalho, no app e no teclado: antes de salvar
 * (conferir se a gravação ficou boa) e na lista (saber qual áudio é qual).
 * Tocar outro áudio para o que estava tocando.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { t } from '../../i18n';
import { canPlay, playAudio, stopAudio } from '../../native/AudioPlayer';
import { makeStyles, radius, spacing, useColors } from '../theme';

/** O botão que está tocando agora (o outro volta para ▶ quando um novo começa). */
let playingId: symbol | null = null;
const listeners = new Set<() => void>();

export function AudioPlayButton({ uri, label, testID, compact }: { uri?: string; label?: boolean; testID?: string; compact?: boolean }) {
  const styles = useStyles();
  const colors = useColors();
  const me = useRef(Symbol('audio')).current;
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const sync = () => setPlaying(playingId === me);
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
      // Saiu da tela tocando: para
      if (playingId === me) {
        playingId = null;
        stopAudio();
      }
    };
  }, [me]);

  if (!canPlay || !uri) return null;

  const set = (id: symbol | null) => {
    playingId = id;
    listeners.forEach(fn => fn());
  };

  const toggle = async () => {
    if (playing) {
      set(null);
      await stopAudio();
      return;
    }
    setFailed(false);
    set(me);
    try {
      await playAudio(uri);
    } catch {
      setFailed(true);
    } finally {
      if (playingId === me) set(null);
    }
  };

  const a11y = playing ? t('Parar o áudio') : t('Ouvir o áudio');
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={{ selected: playing }}
      hitSlop={6}
      onPress={toggle}
      style={({ pressed }) => [styles.btn, compact && styles.btnCompact, playing && styles.btnOn, pressed && { opacity: 0.7 }]}>
      {/* ▶ ou ■ desenhados (sem depender de um ícone a mais) */}
      {playing ? <View style={[styles.stop, { backgroundColor: colors.onPrimary }]} /> : <View style={[styles.play, { borderLeftColor: colors.primaryText }]} />}
      {label ? (
        <Text style={[styles.text, playing && styles.textOn]} numberOfLines={1}>
          {failed ? t('Não tocou') : playing ? t('Parar') : t('Ouvir')}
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
  stop: { width: 11, height: 11, borderRadius: 2 },
  text: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  textOn: { color: colors.onPrimary },
}));
