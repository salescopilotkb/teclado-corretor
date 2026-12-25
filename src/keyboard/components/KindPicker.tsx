/**
 * O que é o compromisso: Reunião, Tarefa ou uma etiqueta da pessoa ("Médico"), que ela
 * cria no "+". Usado no cadastro da Agenda do app e do teclado.
 */
import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { cleanTag } from '../../crm/crm';
import { t } from '../../i18n';
import { Repo } from '../../storage/storage';
import type { AgendaKind } from '../../types';
import { glassBorder, makeStyles, radius, spacing, useColors } from '../theme';
import { Icon } from './Icon';

export interface KindChoice {
  kind: AgendaKind;
  tag?: string;
}

const MAX_TAG = 24;

/** Nome digitado no "+" → a escolha. Repetiu Reunião ou Tarefa: vale o tipo que já existe. */
export function createKind(typed: string): KindChoice | null {
  const name = cleanTag(typed).slice(0, MAX_TAG).trim();
  if (!name) return null;
  const same = (label: string) => label.toLowerCase() === name.toLowerCase();
  if (same(t('Reunião'))) return { kind: 'meeting' };
  if (same(t('Tarefa'))) return { kind: 'task' };
  return { kind: 'task', tag: Repo.addAgendaTag(name) };
}

export function KindPicker({
  value,
  onChange,
  adding,
  onAdd,
  onCard,
}: {
  value: KindChoice;
  onChange: (choice: KindChoice) => void;
  /** O campo do nome novo está aberto. */
  adding: boolean;
  onAdd: () => void;
  onCard?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const tags = Repo.getAgendaTags();
  // Etiqueta que já saiu da lista (ou veio de outro celular): continua neste compromisso
  if (value.tag && !tags.includes(value.tag)) tags.push(value.tag);
  const choices: KindChoice[] = [{ kind: 'meeting' }, { kind: 'task' }, ...tags.map(tag => ({ kind: 'task' as const, tag }))];
  return (
    <View style={styles.box} accessibilityRole="radiogroup">
      {choices.map(c => {
        const on = c.tag ? c.tag === value.tag : !value.tag && c.kind === value.kind;
        return (
          <Pressable
            key={c.tag ? `tag-${c.tag}` : c.kind}
            testID={c.tag ? `agenda-tag-${c.tag}` : `agenda-kind-${c.kind}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.chip, onCard && styles.chipOnCard, on && styles.chipOn]}
            onPress={() => onChange(c)}>
            <Icon name={c.tag ? 'etiquetas' : c.kind === 'task' ? 'check' : 'calendario'} size={15} color={on ? colors.onPrimary : colors.textMuted} />
            <Text style={[styles.text, on && styles.textOn]} numberOfLines={1}>
              {c.tag ?? (c.kind === 'task' ? t('Tarefa') : t('Reunião'))}
            </Text>
          </Pressable>
        );
      })}
      <Pressable
        testID="agenda-tag-add"
        accessibilityRole="button"
        accessibilityLabel={t('Nova etiqueta')}
        accessibilityState={{ expanded: adding }}
        hitSlop={6}
        style={[styles.chip, styles.add]}
        onPress={onAdd}>
        <Icon name={adding ? 'fechar' : 'adicionar'} size={17} color={colors.primaryText} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  box: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    minHeight: 38,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
  },
  chipOnCard: { backgroundColor: colors.surfaceAlt },
  chipOn: { backgroundColor: colors.primary },
  text: { flexShrink: 1, fontSize: 14, fontWeight: '600', color: colors.textMuted },
  textOn: { color: colors.onPrimary },
  // Contorno inteiro numa cor só: tracejado com o topo de outra cor some no iPhone
  add: { width: 44, paddingHorizontal: 0, justifyContent: 'center', borderWidth: 1, borderColor: colors.primary, borderTopColor: colors.primary, backgroundColor: colors.primarySoft },
}));
