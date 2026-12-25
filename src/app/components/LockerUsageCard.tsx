/**
 * Medidor de espaço do Locker: quanto a pessoa já usou do plano (Basic 100 GB,
 * Plus 500 GB, Pro 1 TB ou Enterprise personalizado). Relê quando os arquivos
 * mudam (envio, exclusão, outro aparelho, Locker web).
 */
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { getLanguage, t } from '../../i18n';
import { formatBytes, lockerPlanName } from '../../files/limits';
import { lockerUsage, onLockerChange } from '../../files/locker';
import type { LockerUsage } from '../../files/locker';
import { makeStyles, radius, spacing } from '../../keyboard/theme';
import { GlowCard } from './GlowCard';
import { FolderBadge } from './HomeScenes';
import { CardTitle } from './ui';

/** A partir daqui a barra fica vermelha e aparece o aviso. */
const ALMOST_FULL = 0.9;

export function LockerUsageCard({ refreshKey }: { refreshKey?: unknown }) {
  const styles = useStyles();
  const [usage, setUsage] = useState<LockerUsage | null>(null);

  useEffect(() => {
    let alive = true;
    const read = () =>
      lockerUsage().then(u => {
        if (alive) setUsage(u);
      });
    read();
    const off = onLockerChange(read);
    return () => {
      alive = false;
      off();
    };
  }, [refreshKey]);

  if (!usage) return null;
  const lang = getLanguage();
  const fraction = usage.limit > 0 ? Math.min(1, usage.used / usage.limit) : 0;
  const almostFull = fraction >= ALMOST_FULL;

  return (
    <GlowCard variant="hero" radius={24} glow={0.8} contentStyle={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <Text style={styles.plan}>{t('Plano {plan}', { plan: lockerPlanName(usage.plan) })}</Text>
          <CardTitle>{t('Espaço do Locker')}</CardTitle>
          <Text style={styles.amount}>
            {t('{used} de {limit} usados', { used: formatBytes(usage.used, lang), limit: formatBytes(usage.limit, lang) })}
            {usage.estimate ? ` · ${t('estimativa deste aparelho')}` : ''}
          </Text>
        </View>
        <FolderBadge />
      </View>
      <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(fraction * 100) }}>
        <View style={[styles.fill, almostFull && styles.fillFull, { width: `${Math.max(fraction * 100, usage.used > 0 ? 2 : 0)}%` }]} />
      </View>
      {usage.plan === 'enterprise' ? (
        <Text style={styles.note}>{t('Espaço personalizado do seu plano. Para mudar, fale com o suporte.')}</Text>
      ) : almostFull ? (
        <Text style={[styles.note, styles.noteFull]}>
          {t('Seu Locker está quase cheio. Libere espaço ou mude de plano: Basic 100 GB, Plus 500 GB, Pro 1 TB ou Enterprise.')}
        </Text>
      ) : null}
    </GlowCard>
  );
}

const useStyles = makeStyles(colors => ({
  card: { padding: 18, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headText: { flex: 1, gap: 2 },
  plan: { fontSize: 12, fontWeight: '700', color: colors.primaryText, textTransform: 'uppercase', letterSpacing: 0.6 },
  track: { height: 8, borderRadius: radius.pill, backgroundColor: colors.surfaceAlt, overflow: 'hidden', marginTop: 2 },
  fill: { height: '100%', borderRadius: radius.pill, backgroundColor: colors.primary },
  fillFull: { backgroundColor: colors.danger },
  amount: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, marginTop: 2 },
  note: { fontSize: 12, lineHeight: 17, color: colors.textMuted, marginTop: 2 },
  noteFull: { color: colors.danger },
}));
