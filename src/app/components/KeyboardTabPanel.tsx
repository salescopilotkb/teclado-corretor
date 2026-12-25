/**
 * O que tem dentro de uma aba do teclado, para organizar no app (Configurações do teclado ›
 * Ordem das abas do menu): tocar numa aba da prévia mostra aqui os itens dela, e arrastar
 * muda a ordem. São os mesmos dados do teclado (Repo e Locker): vale nos dois na hora.
 *
 * Arrasta pelas listrinhas (na hora) ou segurando a linha, como no teclado.
 */
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { AGENDA_GROUPS, GROUP_LABEL, formatDayShort, groupOf, todayISO } from '../../agenda/agenda';
import type { AgendaGroup } from '../../agenda/agenda';
import { lastContactLabel, sortLeads } from '../../crm/crm';
import { filesIn, folderPath, folderSummary, keyboardView, LOCKER_NAME, subfolders, withPositions } from '../../files/files';
import { lockerSaveFile, lockerSaveFolder } from '../../files/locker';
import { t } from '../../i18n';
import { formatClock } from '../../i18n/clock';
import { fileIcon, Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { liftProps, ReorderArea, ReorderHandle, ReorderItem, useDragScroll, useReorder } from '../../keyboard/components/Reorder';
import type { DragScroll } from '../../keyboard/components/Reorder';
import { brand, makeStyles, radius, spacing } from '../../keyboard/theme';
import { usePlan } from '../../plans/usePlan';
import { getSegment } from '../../segments/segments';
import { orderAgenda } from '../../storage/order';
import { Repo } from '../../storage/storage';
import type { MenuTab, ShortcutsData } from '../../types';
import { formatPrice } from '../../utils/formatters';
import { FitImage } from '../../keyboard/components/FitImage';

interface Row {
  id: string;
  title: string;
  subtitle?: string;
  icon: IconName;
  image?: string;
  /** Pasta: abre para organizar o que tem dentro. */
  onOpen?: () => void;
}

interface Section {
  key: string;
  rows: Row[];
  onReorder: (rows: Row[]) => void;
}

interface Choice {
  key: string;
  label: string;
}

/** As linhas arrastadas viram de novo os itens de verdade, na ordem nova. */
const pick = <T extends { id: string }>(items: T[], rows: Row[]): T[] => {
  const byId = new Map(items.map(i => [i.id, i]));
  return rows.map(r => byId.get(r.id)).filter((x): x is T => !!x);
};

export function KeyboardTabPanel({
  tab,
  onDragChange,
  scroll: pageScroll,
}: {
  tab: MenuTab;
  onDragChange?: (dragging: boolean) => void;
  /** A rolagem da página: a lista fica no fluxo dela, sem caixa com rolagem própria. */
  scroll?: DragScroll;
}) {
  const styles = useStyles();
  const ownScroll = useDragScroll();
  const scroll = pageScroll ?? ownScroll;
  const readOnlyLocker = usePlan().role === 'dependent';
  /** Relê os dados depois de gravar. */
  const [, setVersion] = useState(0);
  const changed = () => setVersion(v => v + 1);
  /** Pasta aberta (Locker e produtos). */
  const [level, setLevel] = useState<string | null>(null);
  const [shortcut, setShortcut] = useState<keyof ShortcutsData>('texts');
  const [kind, setKind] = useState<AgendaGroup>('meeting');

  const segment = getSegment(Repo.getSegment());
  let title = '';
  let onBack: (() => void) | undefined;
  let sections: Section[] = [];
  let choices: { options: Choice[]; value: string; onChange: (v: string) => void } | null = null;
  let empty = t('Nada aqui ainda.');
  let disabled = false;

  if (tab === 'files') {
    const view = keyboardView(Repo.getFiles());
    const at = level && view.folders.some(f => f.id === level) ? level : null;
    const path = folderPath(view, at);
    const folders = subfolders(view, at);
    const files = filesIn(view, at);
    title = at ? path[path.length - 1]?.name ?? LOCKER_NAME : LOCKER_NAME;
    if (at) onBack = () => setLevel(path.length > 1 ? path[path.length - 2].id : null);
    disabled = readOnlyLocker;
    sections = [
      {
        key: 'folders',
        rows: folders.map(f => ({ id: f.id, title: f.name, subtitle: folderSummary(view, f.id), icon: 'pasta', onOpen: () => setLevel(f.id) })),
        onReorder: rows => withPositions(pick(folders, rows)).forEach(f => lockerSaveFolder(f)),
      },
      {
        key: 'files',
        rows: files.map(f => ({ id: f.id, title: f.title, icon: fileIcon(f.type), image: f.type === 'image' ? f.url : undefined })),
        onReorder: rows => withPositions(pick(files, rows)).forEach(f => lockerSaveFile(f)),
      },
    ];
  } else if (tab === 'products') {
    const folders = Repo.getFolders();
    const folder = level ? folders.find(f => f.id === level) : undefined;
    title = folder?.name ?? segment.terms.catalog;
    if (folder) {
      onBack = () => setLevel(null);
      sections = [
        {
          key: folder.id,
          rows: folder.products.map(p => ({ id: p.id, title: p.title, subtitle: formatPrice(p, segment), icon: 'foto', image: p.photos[0]?.url })),
          onReorder: rows => Repo.reorderProducts(folder.id, pick(folder.products, rows)),
        },
      ];
    } else {
      sections = [
        {
          key: 'catalog',
          rows: folders.map(f => ({
            id: f.id,
            title: f.name,
            subtitle: f.products.length === 1 ? t('1 item') : t('{n} itens', { n: f.products.length }),
            icon: 'pasta',
            onOpen: () => setLevel(f.id),
          })),
          onReorder: rows => Repo.reorderFolders(pick(folders, rows)),
        },
      ];
    }
  } else if (tab === 'shortcuts') {
    const all = Repo.getShortcuts();
    title = t('Atalhos');
    choices = {
      options: [
        { key: 'texts', label: `${t('Texto')} (${all.texts.length})` },
        { key: 'audios', label: `${t('Áudio')} (${all.audios.length})` },
        { key: 'links', label: `${t('Link')} (${all.links.length})` },
      ],
      value: shortcut,
      onChange: v => setShortcut(v as keyof ShortcutsData),
    };
    const rows: Row[] =
      shortcut === 'texts'
        ? all.texts.map(x => ({ id: x.id, title: x.title, subtitle: x.text, icon: 'respostas' }))
        : shortcut === 'audios'
          ? all.audios.map(x => ({ id: x.id, title: x.title, subtitle: x.duration || undefined, icon: 'audio' }))
          : all.links.map(x => ({ id: x.id, title: x.title, subtitle: x.url, icon: 'compartilhar' }));
    sections = [
      {
        key: shortcut,
        rows,
        onReorder: next => Repo.reorderShortcuts(shortcut, pick<{ id: string }>(all[shortcut], next) as ShortcutsData[keyof ShortcutsData]),
      },
    ];
  } else if (tab === 'agenda') {
    // Do mês atual em diante (os meses passados continuam como estão)
    const from = `${todayISO().slice(0, 8)}01`;
    const items = orderAgenda(Repo.getAgenda()).filter(i => i.date >= from);
    const shown = items.filter(i => groupOf(i) === kind);
    title = t('Agenda');
    choices = {
      options: AGENDA_GROUPS.filter(g => g !== 'other' || kind === 'other' || items.some(i => i.tag)).map(g => ({
        key: g,
        label: `${t(GROUP_LABEL[g])} (${items.filter(i => groupOf(i) === g).length})`,
      })),
      value: kind,
      onChange: v => setKind(v as AgendaGroup),
    };
    sections = [
      {
        key: kind,
        rows: shown.map(i => ({
          id: i.id,
          title: i.title,
          subtitle: `${formatDayShort(i.date)} · ${i.time ? formatClock(i.time) : t('Dia todo')}${i.clientName ? ` · ${i.clientName}` : ''}`,
          icon: i.tag ? 'etiquetas' : i.kind === 'task' ? 'check' : 'calendario',
        })),
        onReorder: rows => Repo.reorderAgenda(pick(shown, rows)),
      },
    ];
  } else if (tab === 'crm') {
    const leads = sortLeads(Repo.getCRM());
    title = t('Clientes');
    sections = [
      {
        key: 'crm',
        rows: leads.map(l => ({ id: l.id, title: l.clientName, subtitle: `${t(l.stage)} · ${lastContactLabel(l)}`, icon: 'clientes' })),
        onReorder: rows => Repo.reorderLeads(pick(leads, rows)),
      },
    ];
  } else {
    title = t('Mais');
    empty = t('As ferramentas desta aba têm lugar fixo.');
  }

  const filled = sections.filter(s => s.rows.length > 0);
  return (
    <View testID={`tab-panel-${tab}`}>
      <View style={styles.bar}>
        {onBack ? (
          <Pressable testID="tab-panel-back" accessibilityRole="button" accessibilityLabel={t('Voltar')} hitSlop={8} style={styles.back} onPress={onBack}>
            <Icon name="voltar" size={18} color="#B9BFCC" />
            <Text style={styles.title} numberOfLines={1}>
              {title}
            </Text>
          </Pressable>
        ) : (
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
        )}
      </View>
      {choices ? (
        <View style={styles.choices} accessibilityRole="tablist">
          {choices.options.map(o => {
            const on = o.key === choices!.value;
            return (
              <Pressable
                key={o.key}
                testID={`tab-panel-choice-${o.key}`}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.choice, on && styles.choiceOn]}
                onPress={() => choices!.onChange(o.key)}>
                <Text style={[styles.choiceText, on && styles.choiceTextOn]} numberOfLines={1}>
                  {o.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {pageScroll ? (
        // Na página de configurações: a lista fica no fluxo dela (uma rolagem só)
        <View style={styles.list}>
          {filled.length === 0 ? <Text style={styles.empty}>{empty}</Text> : null}
          {filled.map(s => (
            <DragSection
              key={s.key}
              section={s}
              scroll={scroll}
              disabled={disabled}
              onDragChange={onDragChange}
              onReorder={rows => {
                s.onReorder(rows);
                changed();
              }}
            />
          ))}
        </View>
      ) : (
        // Fora de uma página que rola: a lista rola aqui dentro, como no teclado
        <View ref={scroll.boxRef} collapsable={false} style={styles.listBox}>
          <ScrollView {...(scroll.props as object)} nestedScrollEnabled keyboardShouldPersistTaps="always" contentContainerStyle={styles.list}>
          {filled.length === 0 ? <Text style={styles.empty}>{empty}</Text> : null}
          {filled.map(s => (
            <DragSection
              key={s.key}
              section={s}
              scroll={scroll}
              disabled={disabled}
              onDragChange={onDragChange}
              onReorder={rows => {
                s.onReorder(rows);
                changed();
              }}
            />
          ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

function DragSection({
  section,
  scroll,
  disabled,
  onReorder,
  onDragChange,
}: {
  section: Section;
  scroll: DragScroll;
  disabled: boolean;
  onReorder: (rows: Row[]) => void;
  onDragChange?: (dragging: boolean) => void;
}) {
  const styles = useStyles();
  const reorder = useReorder({ items: section.rows, onReorder, scroll, disabled, onDragChange });
  return (
    <ReorderArea reorder={reorder}>
      {reorder.items.map(row => (
        <ReorderItem key={row.id} id={row.id} style={styles.slot}>
          <View style={[styles.row, reorder.context.activeId === row.id && styles.rowLifted]} testID={`tab-panel-row-${row.id}`}>
            {disabled ? null : <ReorderHandle id={row.id} color="#B9BFCC" />}
            <Pressable
              {...liftProps(reorder, row.id)}
              style={[styles.rowMain, disabled && styles.rowAlone]}
              onPress={row.onOpen}
              accessibilityRole={row.onOpen ? 'button' : undefined}>
              {row.image ? <FitImage uri={row.image} style={styles.thumb} /> : <Icon name={row.icon} size={20} color="#FFB4A3" />}
              <View style={styles.flex}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {row.title}
                </Text>
                {row.subtitle ? (
                  <Text style={styles.rowText} numberOfLines={1}>
                    {row.subtitle}
                  </Text>
                ) : null}
              </View>
              {row.onOpen ? <Icon name="avancar" size={16} color="#8C93A1" /> : null}
            </Pressable>
          </View>
        </ReorderItem>
      ))}
    </ReorderArea>
  );
}

// Sempre grafite, como a moldura do teclado em volta
const useStyles = makeStyles(() => ({
  flex: { flex: 1 },
  bar: { flexDirection: 'row', alignItems: 'center', minHeight: 38, paddingHorizontal: spacing.md, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.06)' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1 },
  title: { fontSize: 15, fontWeight: '600', color: '#F5F6F8', flexShrink: 1 },
  choices: { flexDirection: 'row', gap: 4, marginHorizontal: spacing.sm, marginBottom: 4, padding: 3, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.06)' },
  choice: { flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  choiceOn: { backgroundColor: brand.coral },
  choiceText: { fontSize: 13, fontWeight: '600', color: '#B9BFCC' },
  choiceTextOn: { color: '#FFFFFF' },
  listBox: { height: 300 },
  list: { paddingHorizontal: spacing.sm, paddingBottom: spacing.sm },
  slot: { paddingTop: 6 },
  empty: { color: '#8C93A1', fontSize: 13, textAlign: 'center', marginTop: spacing.xl, paddingHorizontal: spacing.lg },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent', backgroundColor: '#2C2F37' },
  rowLifted: { backgroundColor: '#3A3330', borderColor: brand.coral },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingRight: spacing.sm },
  rowAlone: { paddingLeft: spacing.sm },
  thumb: { width: 30, height: 30, borderRadius: 6, backgroundColor: 'rgba(255,255,255,0.1)' },
  rowTitle: { fontSize: 14, fontWeight: '500', color: '#F5F6F8' },
  rowText: { fontSize: 12, color: '#A3A9B6', marginTop: 1 },
}));
