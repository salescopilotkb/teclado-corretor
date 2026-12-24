/** Faixa fina embaixo do cabeçalho: algo que o app está fazendo agora. */
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';

export function StatusBanner({ text, testID }: { text: string; testID?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View testID={testID} style={styles.box} accessibilityLiveRegion="polite">
      <ActivityIndicator size="small" color={colors.primaryText} />
      <Text style={styles.text}>{text}</Text>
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
  text: { flex: 1, fontSize: 13, lineHeight: 18, fontWeight: '600', color: colors.text },
}));
