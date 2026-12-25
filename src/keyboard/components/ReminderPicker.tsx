/**
 * Campo "Avisar" do compromisso (app e teclado): sem aviso, na hora, 15/30 min,
 * 1 h, 1 dia antes ou "Personalizado" (dia com setas + horário, ex.: 9h do dia).
 */
import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { addDays, formatDayLong } from '../../agenda/agenda';
import { defaultCustomReminder, reminderOptions, splitReminderAt } from '../../agenda/reminders';
import { t } from '../../i18n';
import type { ReminderOption } from '../../types';
import { glassBorder, makeStyles, radius, spacing, touchTarget, useColors } from '../theme';
import { Icon } from './Icon';
import { ChoiceRow } from './KeyboardForm';

const pad = (n: number) => String(n).padStart(2, '0');
/** Horários do aviso personalizado: 06:00 a 22:30, de meia em meia hora. */
const SLOTS: string[] = Array.from({ length: 34 }, (_, i) => `${pad(6 + Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

export function ReminderPicker({
  value,
  at,
  date,
  onChange,
  onCard,
}: {
  value: ReminderOption;
  /** Aviso personalizado: "AAAA-MM-DD HH:MM". */
  at: string | undefined;
  /** Dia do compromisso (o personalizado começa nele). */
  date: string;
  onChange: (value: ReminderOption, at: string | undefined) => void;
  /** Dentro de um card do app. */
  onCard?: boolean;
}) {
  const colors = useColors();
  const styles = useStyles();
  const custom = splitReminderAt(at) ?? splitReminderAt(defaultCustomReminder(date))!;
  const [day, time] = custom;
  const slots = SLOTS.includes(time) ? SLOTS : [...SLOTS, time].sort();

  return (
    <View style={styles.box}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always">
        <ChoiceRow
          onCard={onCard}
          options={reminderOptions()}
          value={value}
          onChange={v => onChange(v, v === 'custom' ? at ?? defaultCustomReminder(date) : undefined)}
        />
      </ScrollView>
      {value === 'custom' ? (
        <>
          <View style={[styles.dateRow, onCard && styles.dateRowOnCard]}>
            <Pressable accessibilityLabel={t('Dia anterior')} hitSlop={8} style={styles.dateNav} onPress={() => onChange('custom', `${addDays(day, -1)} ${time}`)}>
              <Icon name="voltar" size={18} color={colors.text} />
            </Pressable>
            <Text style={styles.dateText}>{formatDayLong(day)}</Text>
            <Pressable accessibilityLabel={t('Próximo dia')} hitSlop={8} style={styles.dateNav} onPress={() => onChange('custom', `${addDays(day, 1)} ${time}`)}>
              <Icon name="avancar" size={18} color={colors.text} />
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always">
            <ChoiceRow onCard={onCard} options={slots.map(s => ({ value: s, label: s }))} value={time} onChange={s => onChange('custom', `${day} ${s}`)} />
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  box: { gap: spacing.sm },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    minHeight: touchTarget,
  },
  dateRowOnCard: { backgroundColor: colors.surfaceAlt, ...glassBorder(colors) },
  dateNav: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontSize: 15, fontWeight: '600', color: colors.text },
}));
