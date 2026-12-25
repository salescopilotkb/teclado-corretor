/**
 * Foto de perfil redonda (topo do app, Ajustes, criação da conta). Sem foto: as
 * iniciais do nome no círculo coral, como antes.
 */
import React, { useEffect, useState } from 'react';
import { Image, Text, View } from 'react-native';
import { makeStyles } from '../../keyboard/theme';

/** Iniciais do nome ("Ana Souza" → "AS"). */
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'K';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export function ProfilePhoto({ uri, name, size = 40 }: { uri?: string; name: string; size?: number }) {
  const styles = useStyles();
  // A foto não abriu (sem internet, ou a pessoa trocou): as iniciais, em vez de um círculo vazio
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const box = { width: size, height: size, borderRadius: size / 2 };
  if (uri && !failed) {
    return <Image resizeMethod="resize" source={{ uri }} onError={() => setFailed(true)} style={[styles.photo, box]} accessibilityIgnoresInvertColors />;
  }
  return (
    <View style={[styles.initials, box]}>
      <Text style={[styles.initialsText, { fontSize: Math.round(size * 0.36) }]}>{initialsOf(name)}</Text>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  photo: { backgroundColor: colors.surfaceAlt },
  initials: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  initialsText: { color: colors.onPrimary, fontWeight: '700' },
}));
