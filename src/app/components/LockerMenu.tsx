/**
 * Menu do Locker no app (o botão ⋯ da página do Locker): o mesmo que o menu do
 * Locker web. Ver (Meu Locker, Recentes, Com estrela, Lixeira), criar (pasta,
 * arquivo), organizar (ordem, grade ou lista, o teclado) e o Locker no computador.
 */
import React from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { t } from '../../i18n';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { glassField, glassSelected, iconCoral } from './GlassBits';

export type LockerView = 'drive' | 'recent' | 'starred' | 'trash';
export type LockerSort = 'manual' | 'name' | 'newest' | 'size';
export type LockerLayout = 'grid' | 'list';

export const SORT_LABELS: Record<LockerSort, string> = {
  manual: 'Minha ordem',
  name: 'Nome',
  newest: 'Mais recentes',
  size: 'Tamanho',
};

interface Props {
  visible: boolean;
  onClose: () => void;
  view: LockerView;
  onView: (v: LockerView) => void;
  sort: LockerSort;
  onSort: (s: LockerSort) => void;
  layout: LockerLayout;
  onLayout: (l: LockerLayout) => void;
  /** Só para ver (Locker da empresa no dependente): sem criar nem organizar. */
  readOnly: boolean;
  /** Funcionário: a lixeira é da empresa (ele não vê). */
  hideTrash?: boolean;
  onNewFolder: () => void;
  onAddFile: () => void;
  onOrganizeKeyboard: () => void;
  onOpenWeb?: () => void;
  /** Pro e Enterprise (a conta que assina): a equipe. */
  onTeams?: () => void;
}

export function LockerMenu(p: Props) {
  const styles = useStyles();
  const pick = (fn: () => void) => () => {
    p.onClose();
    fn();
  };
  const views: Array<{ v: LockerView; icon: IconName; label: string }> = [
    { v: 'drive', icon: 'pasta', label: t('Meu Locker') },
    { v: 'recent', icon: 'calendario', label: t('Recentes') },
    { v: 'starred', icon: 'favoritos', label: t('Com estrela') },
    ...(p.readOnly || p.hideTrash ? [] : [{ v: 'trash' as const, icon: 'lixeira' as const, label: t('Lixeira') }]),
  ];
  return (
    <Modal visible={p.visible} transparent animationType="slide" onRequestClose={p.onClose} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={p.onClose} accessibilityLabel={t('Fechar')} />
      <View style={styles.sheet} testID="locker-menu">
        <View style={styles.grabber} />
        <ScrollView contentContainerStyle={styles.body} bounces={false}>
          {p.readOnly ? null : (
            <View style={styles.createRow}>
              <BigAction testID="locker-menu-new-folder" icon="novaPasta" label={t('Nova pasta')} onPress={pick(p.onNewFolder)} />
              <BigAction testID="locker-menu-add-file" icon="adicionar" label={t('Novo arquivo')} onPress={pick(p.onAddFile)} />
            </View>
          )}

          <Text style={styles.group}>{t('Ver')}</Text>
          {views.map(item => (
            <Row
              key={item.v}
              testID={`locker-menu-view-${item.v}`}
              icon={item.icon}
              label={item.label}
              on={p.view === item.v}
              onPress={pick(() => p.onView(item.v))}
            />
          ))}

          <Text style={styles.group}>{t('Ordenar por')}</Text>
          <View style={styles.chips}>
            {(Object.keys(SORT_LABELS) as LockerSort[]).map(s => (
              <Chip key={s} testID={`locker-menu-sort-${s}`} label={t(SORT_LABELS[s])} on={p.sort === s} onPress={() => p.onSort(s)} />
            ))}
          </View>

          <Text style={styles.group}>{t('Exibir')}</Text>
          <View style={styles.chips}>
            <Chip testID="locker-menu-grid" label={t('Grade')} on={p.layout === 'grid'} onPress={() => p.onLayout('grid')} />
            <Chip testID="locker-menu-list" label={t('Lista')} on={p.layout === 'list'} onPress={() => p.onLayout('list')} />
          </View>

          <Text style={styles.group}>{t('Mais')}</Text>
          {p.readOnly || p.hideTrash ? null : <Row testID="locker-menu-keyboard" icon="teclado" label={t('Organizar o teclado')} onPress={pick(p.onOrganizeKeyboard)} />}
          {p.onTeams ? <Row testID="locker-menu-teams" icon="clientes" label="Teams" onPress={pick(p.onTeams)} /> : null}
          {p.onOpenWeb ? <Row testID="locker-menu-web" icon="globo" label={t('Abrir no computador')} onPress={pick(p.onOpenWeb)} /> : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

function BigAction({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.big, pressed && styles.pressed]}>
      <Icon name={icon} size={22} color={iconCoral(colors)} strokeWidth={1.9} />
      <Text style={styles.bigText}>{label}</Text>
    </Pressable>
  );
}

function Row({ icon, label, on, onPress, testID }: { icon: IconName; label: string; on?: boolean; onPress: () => void; testID?: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={({ pressed }) => [styles.row, on && styles.rowOn, pressed && styles.pressed]}>
      <Icon name={icon} size={20} color={iconCoral(colors)} strokeWidth={1.9} />
      <Text style={[styles.rowText, on && styles.rowTextOn]}>{label}</Text>
      {on ? <Icon name="check" size={18} color={colors.primary} /> : null}
    </Pressable>
  );
}

function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, on && styles.chipOn, pressed && styles.pressed]}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles(colors => ({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    maxHeight: '82%',
    backgroundColor: colors.canvas,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingTop: spacing.sm,
  },
  grabber: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: colors.border, marginBottom: spacing.sm },
  body: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl + 24, gap: 6 },
  createRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.sm },
  big: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.md,
    borderRadius: radius.lg,
    ...glassSelected(colors),
  },
  bigText: { fontSize: 14, fontWeight: '700', color: colors.text },
  group: { marginTop: spacing.md, marginBottom: 2, fontSize: 12, fontWeight: '700', letterSpacing: 0.6, color: colors.textMuted, textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 46, paddingHorizontal: spacing.md, borderRadius: radius.md },
  rowOn: { backgroundColor: colors.surfaceAlt },
  rowText: { flex: 1, fontSize: 15, color: colors.text },
  rowTextOn: { fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 8, borderRadius: 999, ...glassField(colors) },
  chipOn: glassSelected(colors),
  chipText: { fontSize: 13.5, fontWeight: '600', color: colors.textSecondary },
  chipTextOn: { color: colors.primaryText },
  pressed: { opacity: 0.7 },
}));
