/**
 * Lixeira do Locker no app (como no Locker web): restaurar ou excluir de vez.
 * Precisa de internet (o que está na lixeira não fica no aparelho).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Text, View } from 'react-native';
import { t } from '../../i18n';
import { fileIcon } from '../../keyboard/components/Icon';
import { makeStyles, spacing, useColors } from '../../keyboard/theme';
import { lockerDeleteForever, lockerRestore, lockerTrash } from '../../files/locker';
import type { LockerTrash } from '../../files/locker';
import { usePlan } from '../../plans/usePlan';
import { Button, Card, CardText, EmptyState, MenuGroup, MenuRow } from './ui';

export function LockerTrashView({ onChanged }: { onChanged: () => void }) {
  const colors = useColors();
  const styles = useStyles();
  const days = usePlan().limits.trashDays;
  const [trash, setTrash] = useState<LockerTrash | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError(null);
    lockerTrash()
      .then(setTrash)
      .catch(e => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
      onChanged();
      load();
    } catch (e) {
      Alert.alert(t('Atenção'), e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const restore = (sel: { folders: string[]; files: string[] }) => run(() => lockerRestore(sel));
  const destroy = (sel: { folders: string[]; files: string[] }, title: string, text: string) =>
    trash &&
    Alert.alert(title, text, [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Excluir para sempre'), style: 'destructive', onPress: () => run(() => lockerDeleteForever(trash, sel)) },
    ]);

  const ask = (kind: 'folder' | 'file', id: string, name: string) =>
    Alert.alert(name, undefined, [
      { text: t('Cancelar'), style: 'cancel' },
      { text: t('Restaurar'), onPress: () => restore(kind === 'folder' ? { folders: [id], files: [] } : { folders: [], files: [id] }) },
      {
        text: t('Excluir para sempre'),
        style: 'destructive',
        onPress: () =>
          destroy(
            kind === 'folder' ? { folders: [id], files: [] } : { folders: [], files: [id] },
            t('Excluir para sempre'),
            t('"{name}" sai do Locker de vez e não dá para desfazer.', { name }),
          ),
      },
    ]);

  if (error) {
    return (
      <Card>
        <CardText>{error}</CardText>
        <Button label={t('Tentar de novo')} variant="secondary" onPress={load} />
      </Card>
    );
  }
  if (!trash) return <ActivityIndicator color={colors.primary} style={styles.loading} />;

  const total = trash.folders.length + trash.files.length;
  if (!total) {
    return <EmptyState icon="lixeira" title={t('A lixeira está vazia')} text={t('O que você excluir no Locker fica aqui por {days} dias antes de sair de vez.', { days })} />;
  }

  return (
    <View style={styles.wrap}>
      <CardText>{t('O que está na lixeira sai de vez depois de {days} dias. Toque num item para restaurar ou excluir.', { days })}</CardText>
      <MenuGroup>
        {trash.folders.map(f => (
          <MenuRow key={f.id} testID={`trash-folder-${f.id}`} icon="pasta" title={f.name} subtitle={t('Pasta')} onPress={() => ask('folder', f.id, f.name)} />
        ))}
        {trash.files.map(f => (
          <MenuRow key={f.id} testID={`trash-file-${f.id}`} icon={fileIcon(f.type)} title={f.title} onPress={() => ask('file', f.id, f.title)} />
        ))}
      </MenuGroup>
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button
            testID="trash-restore-all"
            label={t('Restaurar tudo')}
            variant="secondary"
            disabled={busy}
            onPress={() => restore({ folders: trash.folders.map(f => f.id), files: trash.files.map(f => f.id) })}
          />
        </View>
        <View style={styles.flex}>
          <Button
            testID="trash-empty"
            label={t('Esvaziar lixeira')}
            variant="danger"
            disabled={busy}
            onPress={() =>
              destroy(
                { folders: trash.folders.map(f => f.id), files: trash.files.map(f => f.id) },
                t('Esvaziar lixeira'),
                t('Tudo o que está na lixeira sai do Locker de vez e não dá para desfazer.'),
              )
            }
          />
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  wrap: { gap: spacing.md },
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  loading: { marginTop: spacing.xl },
}));
