/**
 * Personalizar a barra de baixo do app (Início › Personalizar a barra, ou segurar
 * um ícone da barra). O Início fica sempre na frente e Ajustes sempre no fim; a
 * pessoa escolhe até 4 outros entre eles, na ordem em que toca. Vale na hora e entra na cópia na nuvem.
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { t } from '../../i18n';
import { makeStyles, spacing } from '../../keyboard/theme';
import { AppIcon } from '../components/AppIcon';
import { Button, Card, CardText, CardTitle, Page, SubHeader } from '../components/ui';
import { DEFAULT_DOCK, DOCK_LAST, DOCK_MAX, dockChoices, homeApp, setDock } from '../homeApps';
import type { HomeAppId } from '../homeApps';

interface Props {
  dock: HomeAppId[];
  hidden: HomeAppId[];
  onChange: (ids: HomeAppId[]) => void;
  onBack: () => void;
}

const COLUMNS = 3;

export function DockEditorScreen({ dock, hidden, onChange, onBack }: Props) {
  const styles = useStyles();
  const [selected, setSelected] = useState<HomeAppId[]>(dock.filter(id => !hidden.includes(id) && id !== DOCK_LAST));
  const full = selected.length >= DOCK_MAX;

  const apply = (ids: HomeAppId[]) => {
    setSelected(ids);
    setDock(ids);
    onChange(ids);
  };

  const toggle = (id: HomeAppId) => {
    if (selected.includes(id)) apply(selected.filter(x => x !== id));
    else if (!full) apply([...selected, id]);
  };

  // Até 6 ícones na prévia: cada um divide a largura da linha (antes saíam do card)
  const previewSize = selected.length + 2 >= 6 ? 32 : selected.length + 2 === 5 ? 36 : 40;

  const choices = dockChoices(hidden);
  const rows = [];
  for (let i = 0; i < choices.length; i += COLUMNS) rows.push(choices.slice(i, i + COLUMNS));

  return (
    <Page>
      <SubHeader title={t('Personalizar a barra')} onBack={onBack} />

      <Card>
        <CardTitle>{t('Sua barra')}</CardTitle>
        <View style={styles.preview}>
          <View style={styles.previewCell}>
            <AppIcon plain fill label={t('Início')} icon="casa" tint={c => c.primary} size={previewSize} labelLines={1} labelSize={11} onPress={() => {}} />
          </View>
          {selected.map(id => {
            const app = homeApp(id);
            return (
              <View key={id} style={styles.previewCell}>
                <AppIcon plain fill label={app.label} icon={app.icon} tint={app.tint} size={previewSize} labelLines={1} labelSize={11} onPress={() => toggle(id)} />
              </View>
            );
          })}
          {/* Ajustes: fixo no fim */}
          <View style={styles.previewCell}>
            <AppIcon
              plain
              fill
              label={homeApp(DOCK_LAST).label}
              icon={homeApp(DOCK_LAST).icon}
              tint={homeApp(DOCK_LAST).tint}
              size={previewSize}
              labelLines={1}
              labelSize={11}
              onPress={() => {}}
            />
          </View>
        </View>
        <CardText>
          {t('Início e Ajustes ficam sempre nas pontas da barra. Escolha até {max} ícones abaixo, na ordem em que quer vê-los.', { max: DOCK_MAX })}
        </CardText>
      </Card>

      <Card>
        <View style={styles.headRow}>
          <CardTitle>{t('Ícones')}</CardTitle>
          <Text style={styles.count}>{t('{n} de {max}', { n: selected.length, max: DOCK_MAX })}</Text>
        </View>
        <View style={styles.grid}>
          {rows.map((row, r) => (
            <View key={r} style={styles.gridRow}>
              {row.map(app => {
                const checked = selected.includes(app.id);
                return (
                  <View key={app.id} style={styles.gridCell}>
                    <AppIcon
                      plain
                      testID={`dock-choice-${app.id}`}
                      label={app.label}
                      icon={app.icon}
                      tint={app.tint}
                      size={52}
                      checked={checked}
                      dimmed={full && !checked}
                      onPress={() => toggle(app.id)}
                    />
                  </View>
                );
              })}
              {Array.from({ length: COLUMNS - row.length }, (_, i) => (
                <View key={`empty-${i}`} style={styles.gridCell} />
              ))}
            </View>
          ))}
        </View>
        {full && <Text style={styles.hint}>{t('A barra está cheia. Toque num ícone marcado para tirá-lo.')}</Text>}
      </Card>

      <Button label={t('Voltar à barra padrão')} variant="secondary" onPress={() => apply(DEFAULT_DOCK.filter(id => !hidden.includes(id)))} />
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  preview: { flexDirection: 'row', paddingVertical: spacing.sm },
  previewCell: { flex: 1, minWidth: 0, alignItems: 'center' },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { fontSize: 13, fontWeight: '600', color: colors.primaryText },
  grid: { gap: spacing.lg, paddingTop: spacing.sm },
  gridRow: { flexDirection: 'row' },
  gridCell: { flex: 1, alignItems: 'center' },
  hint: { fontSize: 12, lineHeight: 17, color: colors.textMuted },
}));
