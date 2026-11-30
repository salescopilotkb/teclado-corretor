/**
 * Aba Locker no app: o Locker DENTRO do app, no mesmo fundo (aurora) e no mesmo vidro
 * das outras telas. Antes era uma moldura de navegador (barra de endereço e página
 * cinza), que fazia o Locker parecer uma área fora do app.
 *
 * Em cima fica só o aviso (até a pessoa fechar) de que o Locker também abre no
 * navegador do computador, com o botão que copia o endereço do Locker web.
 */
import React, { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { t } from '../../i18n';
import { LOCKER_WEB_URL } from '../../files/locker';
import { storage } from '../../storage/storage';
import { usePlan } from '../../plans/usePlan';
import { Icon } from '../../keyboard/components/Icon';
import { brand, glassBorder, makeStyles, radius, spacing, useColors } from '../../keyboard/theme';

const HINT_CLOSED = 'locker.webHint.closed';

export function LockerFrame({ children }: { children: React.ReactNode }) {
  const colors = useColors();
  const styles = useStyles();
  const [copied, setCopied] = useState(false);
  const [hint, setHint] = useState(() => !storage.getBoolean(HINT_CLOSED));
  // Locker no computador: só com plano (o grátis guarda os 3 arquivos só no app e no teclado)
  const plan = usePlan();
  const host = LOCKER_WEB_URL.replace(/^https?:\/\//, '');

  const copyLink = () => {
    Clipboard.setString(LOCKER_WEB_URL);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
    Alert.alert(
      t('Link copiado'),
      t('Abra {host} no navegador do computador e entre com o mesmo e-mail e senha do KEYCON.', { host }),
    );
  };
  const closeHint = () => {
    storage.set(HINT_CLOSED, true);
    setHint(false);
  };

  return (
    <View style={styles.root} testID="locker-frame">
      {/* Aviso: o Locker também abre no navegador do computador, com o mesmo login */}
      {plan.limits.locker && hint && (
        <View style={styles.hint} testID="locker-web-hint">
          <Icon name="globo" size={16} color={colors.textMuted} />
          <View style={styles.hintBody}>
            <Text style={styles.hintText}>
              {t('Use o Locker também no computador: abra {host} no navegador e entre com o mesmo e-mail e senha do KEYCON.', { host })}
            </Text>
            <Pressable
              testID="locker-copy-link"
              accessibilityRole="button"
              accessibilityLabel={t('Copiar o link do Locker')}
              hitSlop={6}
              style={({ pressed }) => [styles.copy, pressed && styles.pressed]}
              onPress={copyLink}>
              <Icon name={copied ? 'check' : 'link'} size={14} color={brand.white} />
              <Text style={styles.copyText}>{copied ? t('Copiado') : t('Copiar link')}</Text>
            </Pressable>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Fechar aviso')} hitSlop={8} onPress={closeHint}>
            <Icon name="fechar" size={14} color={colors.textMuted} />
          </Pressable>
        </View>
      )}
      <View style={styles.page}>{children}</View>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  root: { flex: 1, backgroundColor: 'transparent' },
  hint: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.glass ? colors.glassFillThin : colors.surface,
    ...glassBorder(colors),
  },
  hintBody: { flex: 1, gap: spacing.sm, alignItems: 'flex-start' },
  hintText: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  copy: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 30,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: brand.coral,
  },
  copyText: { fontSize: 12, fontWeight: '600', color: brand.white },
  pressed: { opacity: 0.8 },
  page: { flex: 1, backgroundColor: 'transparent' },
}));
