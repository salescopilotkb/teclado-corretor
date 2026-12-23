/** Faixa fina embaixo do cabeçalho: algo que o app está fazendo agora (ou acabou de fazer). */
import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';

interface StatusBannerProps {
  text: string;
  /** Sem ícone = em andamento (a rodinha). */
  icon?: IconName;
  danger?: boolean;
  /** 0 a 1; sem valor = sem a barra. */
  progress?: number;
  onClose?: () => void;
  testID?: string;
}

export function StatusBanner({ text, icon, danger, progress, onClose, testID }: StatusBannerProps) {
  const colors = useColors();
  const styles = useStyles();
  const tint = danger ? colors.danger : colors.primaryText;
  return (
    <View testID={testID} style={[styles.box, danger && styles.danger]} accessibilityLiveRegion="polite">
      {icon ? <Icon name={icon} size={18} color={tint} /> : <ActivityIndicator size="small" color={tint} />}
      <View style={styles.texts}>
        <Text style={[styles.text, danger && { color: colors.danger }]}>{text}</Text>
        {progress !== undefined ? (
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${Math.max(3, Math.round(progress * 100))}%` }]} />
          </View>
        ) : null}
      </View>
      {onClose ? (
        <Pressable testID={testID && `${testID}-close`} accessibilityRole="button" accessibilityLabel={t('Fechar')} hitSlop={12} onPress={onClose}>
          <Icon name="fechar" size={16} color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    paddingVertical: spacing.sm + 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
  },
  danger: { backgroundColor: colors.dangerBg },
  texts: { flex: 1, gap: 6 },
  text: { fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.text },
  track: { height: 4, borderRadius: 2, backgroundColor: colors.divider, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2, backgroundColor: colors.primary },
}));
