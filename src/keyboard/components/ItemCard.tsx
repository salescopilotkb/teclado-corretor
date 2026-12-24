import React, { memo } from 'react';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';
import { glassBorder, makeStyles, radius, spacing, useColors } from '../theme';
import type { IconName } from './Icon';
import { IconTile } from './Icon';
import { FitImage } from './FitImage';

interface Props {
  testID?: string;
  title: string;
  subtitle?: string;
  meta?: string;
  /** Ícone funcional à esquerda, no tile cinza-claro do manual. */
  icon?: IconName;
  /** No lugar do ícone (ex.: o microfone que arrasta o áudio). */
  leading?: ReactNode;
  /** Foto do produto em miniatura (substitui o ícone quando presente). */
  imageUri?: string;
  onPress: () => void;
  onLongPress?: () => void;
  /** Quanto segurar até o onLongPress (arrastar para mudar a ordem: src/keyboard/components/Reorder.tsx). */
  delayLongPress?: number;
  onPressOut?: () => void;
  /** Ação à direita (ex.: botão "Usar"), embaixo do meta. */
  trailing?: ReactNode;
  /** Linha de baixo, na largura toda (ex.: a barra de tempo do áudio). */
  footer?: ReactNode;
}

/**
 * Card de lista do KEYCON: superfície branca/grafite, sem bordas, raio de 12.
 */
export const ItemCard = memo(({ testID, title, subtitle, meta, icon, leading, imageUri, onPress, onLongPress, delayLongPress, onPressOut, trailing, footer }: Props) => {
  const colors = useColors();
  const styles = useStyles();
  const row = (
    <>
      {leading ? (
        leading
      ) : imageUri ? (
        <FitImage uri={imageUri} style={styles.thumbImage} />
      ) : icon ? (
        <IconTile name={icon} size={36} />
      ) : null}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {trailing ? (
        <View style={styles.side}>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
          {trailing}
        </View>
      ) : meta ? (
        <Text style={styles.meta}>{meta}</Text>
      ) : null}
    </>
  );
  const card = (
    <Pressable
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={delayLongPress}
      onPressOut={onPressOut}
      android_ripple={{ color: colors.surfaceActive }}
      style={({ pressed }) => [footer ? styles.row : styles.card, pressed && styles.pressed]}>
      {row}
    </Pressable>
  );
  if (!footer) return card;
  // Fora da área de toque: mexer na barra de tempo não abre nem levanta o cartão
  return (
    <View style={styles.box}>
      {card}
      <View style={styles.footer}>{footer}</View>
    </View>
  );
});

const useStyles = makeStyles(colors => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    borderRadius: radius.md,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    marginBottom: spacing.sm,
  },
  pressed: {
    backgroundColor: colors.surfaceAlt,
  },
  box: {
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
  },
  footer: { paddingHorizontal: spacing.md },
  body: {
    flex: 1,
  },
  title: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  subtitle: {
    color: colors.textMuted,
    fontSize: 13,
    marginTop: 2,
    lineHeight: 18,
  },
  side: { alignItems: 'flex-end', gap: 4 },
  meta: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '500',
    marginLeft: 6,
  },
  thumbImage: {
    width: 38,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
}));
