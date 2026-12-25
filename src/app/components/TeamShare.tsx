/**
 * Atalhos, Agenda e Clientes com a equipe (Plus e Pro). Só a conta principal vê estes
 * controles: ela marca, item por item ou tudo de uma vez, o que a equipe enxerga. Sem
 * marcar, fica privado. O funcionário vê o que foi marcado com o selo "Da empresa" e só
 * usa: não muda nem exclui. Ver supabase/functions/_shared/teamShare.ts.
 */
import React from 'react';
import { Alert, Pressable, Switch, Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { hasCompany } from '../../plans/plan';
import { usePlan } from '../../plans/usePlan';
import { Repo } from '../../storage/storage';
import type { TeamSection } from '../../types';
import { iconCoral } from './GlassBits';
import { Card } from './ui';

/** A conta principal de um plano com equipe (só ela escolhe o que a equipe vê). */
export const useCanShareWithTeam = (): boolean => hasCompany(usePlan());

const SHARE_ALL: Record<TeamSection, { title: string; text: string }> = {
  shortcuts: {
    title: 'Mostrar todos os atalhos para a equipe?',
    text: 'A equipe passa a ver e enviar todos os seus textos, áudios e links, inclusive os que você criar depois.',
  },
  agenda: {
    title: 'Mostrar a agenda toda para a equipe?',
    text: 'A equipe passa a ver título, dia, hora, assunto e nome do cliente de todos os seus compromissos, inclusive os que você marcar depois. O telefone do cliente só aparece se ele também estiver visível para a equipe.',
  },
  crm: {
    title: 'Mostrar todos os clientes para a equipe?',
    text: 'A equipe passa a ver nome, telefone, etapa, etiquetas e anotações de todos os seus clientes, inclusive os que você cadastrar depois.',
  },
};

/** No alto da lista: quantos a equipe vê e o "tudo de uma vez". */
export function TeamSectionCard({ section, items, onChanged }: { section: TeamSection; items: Array<{ team?: boolean }>; onChanged: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const can = useCanShareWithTeam();
  const always = Repo.getTeamDefaults().includes(section);
  if (!can || (!items.length && !always)) return null;
  const shared = items.filter(x => x.team).length;
  const all = always && shared === items.length;
  const set = (on: boolean) => {
    Repo.shareSection(section, on);
    onChanged();
  };
  const shareAll = () =>
    Alert.alert(t(SHARE_ALL[section].title), t(SHARE_ALL[section].text), [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Mostrar tudo'), onPress: () => set(true) },
    ]);
  return (
    <Card>
      <View style={styles.head}>
        <Icon name="clientes" size={20} color={iconCoral(colors)} />
        <View style={styles.flex}>
          <Text style={styles.title}>{t('O que a equipe vê')}</Text>
          <Text style={styles.text}>
            {all
              ? t('Tudo, inclusive o que você criar daqui em diante.')
              : shared
                ? t('{n} de {total}. O resto é só seu.', { n: shared, total: items.length })
                : section === 'shortcuts'
                  ? t('Nada: está tudo privado. Toque em "Privado" num atalho para mostrar só ele.')
                  : t('Nada: está tudo privado. Abra um item e ligue "Mostrar para a equipe" para mostrar só ele.')}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        {all ? null : (
          <Pressable testID={`team-all-${section}`} accessibilityRole="button" style={styles.action} onPress={shareAll}>
            <Text style={styles.actionText}>{t('Mostrar tudo')}</Text>
          </Pressable>
        )}
        {shared || always ? (
          <Pressable testID={`team-none-${section}`} accessibilityRole="button" style={styles.action} onPress={() => set(false)}>
            <Text style={styles.actionText}>{t('Deixar tudo privado')}</Text>
          </Pressable>
        ) : null}
      </View>
    </Card>
  );
}

/** No item: "Equipe vê" ou "Privado"; tocar troca. */
export function TeamChip({ on, onChange, testID }: { on: boolean; onChange: (on: boolean) => void; testID?: string }) {
  const styles = useStyles();
  const colors = useColors();
  if (!useCanShareWithTeam()) return null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={t('Mostrar para a equipe')}
      hitSlop={8}
      style={[styles.chip, on && styles.chipOn]}
      onPress={() => onChange(!on)}>
      <Icon name={on ? 'clientes' : 'escudo'} size={14} color={on ? colors.primaryText : colors.textMuted} />
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{on ? t('Equipe vê') : t('Privado')}</Text>
    </Pressable>
  );
}

/** No cadastro e na ficha: liga ou desliga para este item. */
export function TeamSwitch({ on, onChange, text, testID }: { on: boolean; onChange: (on: boolean) => void; text?: string; testID?: string }) {
  const styles = useStyles();
  const colors = useColors();
  if (!useCanShareWithTeam()) return null;
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.title}>{t('Mostrar para a equipe')}</Text>
        <Text style={styles.text}>{on ? text ?? t('A equipe vê e usa, mas não muda nem exclui.') : t('Privado: só você vê.')}</Text>
      </View>
      <Switch testID={testID} value={on} onValueChange={onChange} trackColor={{ true: colors.primary, false: colors.surfaceActive }} thumbColor="#FFFFFF" />
    </View>
  );
}

/** Funcionário: o selo do que veio da conta principal. */
export function CompanyBadge() {
  const styles = useStyles();
  return <Text style={styles.badge}>{t('Da empresa')}</Text>;
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  title: { fontSize: 15, fontWeight: '600', color: colors.text },
  text: { fontSize: 13, lineHeight: 18, color: colors.textMuted, marginTop: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { minHeight: 38, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  actionText: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 30,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  chipOn: { backgroundColor: colors.primarySoft },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  chipTextOn: { color: colors.primaryText },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 48 },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '600',
    color: colors.primaryText,
    backgroundColor: colors.primarySoft,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
}));
