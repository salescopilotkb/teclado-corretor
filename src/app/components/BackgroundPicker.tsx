/**
 * Escolha do plano de fundo do app (Ajustes › Aparência): 6 miniaturas para cada modo,
 * o do tema em uso primeiro. Vale na hora: a cena atrás das telas troca de imagem.
 */
import React from 'react';
import { Image, Pressable, Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { BACKGROUNDS, backgroundImageSource, setBackgroundId, useBackground } from '../backgrounds';
import type { BackgroundScheme } from '../backgrounds';
import { Card, CardText, CardTitle } from './ui';

const COLUMNS = 3;

function SchemeRow({ scheme }: { scheme: BackgroundScheme }) {
  const colors = useColors();
  const styles = useStyles();
  const { id } = useBackground(scheme);
  const rows = [];
  for (let i = 0; i < BACKGROUNDS.length; i += COLUMNS) rows.push(BACKGROUNDS.slice(i, i + COLUMNS));
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{scheme === 'dark' ? t('Modo escuro') : t('Modo claro')}</Text>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map(bg => {
            const selected = bg.id === id;
            return (
              <Pressable
                key={bg.id}
                testID={`background-${scheme}-${bg.id}`}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                accessibilityLabel={t(bg.label)}
                onPress={() => setBackgroundId(scheme, bg.id)}
                style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
                <View style={[styles.thumbWrap, selected && styles.thumbSelected]}>
                  <Image source={backgroundImageSource(bg[scheme])} style={styles.thumb} resizeMode="cover" />
                  {selected && (
                    <View style={styles.check}>
                      <Icon name="check" size={14} color="#FFFFFF" />
                    </View>
                  )}
                </View>
                <Text style={[styles.label, selected && styles.labelSelected]} numberOfLines={1}>
                  {t(bg.label)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

export function BackgroundPicker() {
  const colors = useColors();
  // O do tema em uso primeiro
  const order: BackgroundScheme[] = colors.scheme === 'dark' ? ['dark', 'light'] : ['light', 'dark'];
  return (
    <Card>
      <CardTitle>{t('Plano de fundo')}</CardTitle>
      <CardText>{t('Escolha um para o modo escuro e outro para o claro. Vale só para o app.')}</CardText>
      {order.map(s => (
        <SchemeRow key={s} scheme={s} />
      ))}
    </Card>
  );
}

const useStyles = makeStyles(colors => ({
  group: { gap: spacing.sm },
  groupTitle: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  row: { flexDirection: 'row', gap: spacing.sm },
  cell: { flex: 1, minWidth: 0, gap: 4 },
  pressed: { opacity: 0.75 },
  thumbWrap: {
    aspectRatio: 9 / 16,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  thumbSelected: { borderColor: colors.primary },
  thumb: { width: '100%', height: '100%' },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
  },
  label: { fontSize: 12, color: colors.textMuted, textAlign: 'center' },
  labelSelected: { color: colors.text, fontWeight: '600' },
}));
