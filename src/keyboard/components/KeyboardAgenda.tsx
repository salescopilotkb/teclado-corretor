import { t } from '../../i18n';
import { formatClock } from '../../i18n/clock';
/**
 * Agenda no teclado expandido: calendário do mês e, embaixo, as abas Mês, Reuniões,
 * Tarefas e Outros (o que tem etiqueta da pessoa). "Mês" mostra tudo do mês; as outras, o do dia tocado (ou
 * do mês, sem dia escolhido). Cadastro de reunião ou tarefa: cliente no topo (com
 * "Novo", que abre o cadastro do CRM e volta com o cliente escolhido), título,
 * WhatsApp (só com cliente), assunto, a mensagem para o cliente, dia, horário e o
 * aviso (notificação). Com equipe, duas abas no alto: a agenda privada e a da equipe
 * (src/agenda/scope.ts). Grava no mesmo lugar que a Agenda do app.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import {
  AGENDA_GROUPS,
  GROUP_LABEL,
  addDays,
  busyDays,
  confirmationMessage,
  formatDayLong,
  formatDayShort,
  groupOf,
  itemsOn,
  kindLabel,
  monthName,
  newAgendaId,
  suggestedTime,
  todayISO,
} from '../../agenda/agenda';
import type { AgendaGroup } from '../../agenda/agenda';
import { AGENDA_SCOPES, SCOPE_LABEL, scopeOf, useAgendaRole } from '../../agenda/scope';
import type { AgendaScope } from '../../agenda/scope';
import { DEFAULT_REMINDER, syncReminders } from '../../agenda/reminders';
import { whatsappLink } from '../../crm/crm';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import { orderAgenda } from '../../storage/order';
import { Repo } from '../../storage/storage';
import type { CRMLead, ReminderOption, ScheduleItem } from '../../types';
import { glassBorder, makeStyles, radius, spacing, touchTarget, useColors } from '../theme';
import { Icon } from './Icon';
import { Header } from './KeyboardCRM';
import { KeyboardFormField, KeyboardFormKeys, useKeyboardForm } from './KeyboardForm';
import type { FormFieldSpec } from './KeyboardForm';
import { KindPicker, createKind } from './KindPicker';
import type { KindChoice } from './KindPicker';
import { MonthCalendar, monthOf } from './MonthCalendar';
import type { CalendarMonth } from './MonthCalendar';
import { ReminderPicker } from './ReminderPicker';
import { ReorderFlatList } from './Reorder';
import { ResizeHandle } from './ResizeHandle';
import { TimeField } from './TimeWheel';

interface Props {
  agenda: ScheduleItem[];
  leads: CRMLead[];
  onInsert: (text: string) => void;
  onClose: () => void;
  onChanged: () => void;
  /** Veio do CRM ("Agendar" ou o "Novo" do cadastro): abre o cadastro com o cliente. */
  presetClient?: CRMLead | null;
  /** "Novo" cliente no cadastro: abre o cadastro do CRM (e volta para cá depois). */
  onNewClient?: () => void;
  /** A gaveta foi puxada para baixo: volta ao teclado de letras. */
  onCollapse?: () => void;
}

/**
 * Cadastro guardado enquanto a pessoa cria o cliente no CRM ("Novo"): ao voltar, o
 * compromisso continua como estava, já com o cliente novo escolhido.
 */
interface AgendaDraft {
  item: ScheduleItem | null;
  choice: KindChoice;
  date: string;
  time: string;
  clientId: string;
  reminder: ReminderOption;
  reminderAt: string | undefined;
  team: boolean;
  values: Record<string, string>;
}
let agendaDraft: AgendaDraft | null = null;

/** Dia do mês visto para um compromisso novo (hoje, se for o mês de hoje; senão o dia 1). */
function newItemDate(view: CalendarMonth): string {
  const today = todayISO();
  const first = `${view.year}-${String(view.month + 1).padStart(2, '0')}-01`;
  return today.startsWith(first.slice(0, 8)) ? today : first;
}

/** O que vai para o cliente: a mensagem escrita para o compromisso ou, sem ela, a confirmação. */
const messageFor = (item: ScheduleItem) => item.message?.trim() || confirmationMessage(item);

export function KeyboardAgenda({ agenda: all = [], leads = [], onInsert, onClose, onChanged, presetClient, onNewClient, onCollapse }: Props) {
  // null = o mês inteiro (ao abrir a aba); um dia = só os compromissos dele
  const [day, setDay] = useState<string | null>(null);
  const [view, setView] = useState(() => monthOf(todayISO()));
  const role = useAgendaRole();
  const [scope, setScope] = useState<AgendaScope>('mine');
  const agenda = useMemo(() => (role ? (all || []).filter(a => scopeOf(a) === scope) : all || []), [all, role, scope]);
  // Volta do CRM com um cadastro guardado: reabre ele
  const [form, setForm] = useState<{ item: ScheduleItem | null } | null>(() =>
    agendaDraft ? { item: agendaDraft.item } : presetClient ? { item: null } : null,
  );

  if (form) {
    const draft = agendaDraft;
    agendaDraft = null;
    return (
      <AgendaForm
        item={form.item}
        date={draft?.date ?? form.item?.date ?? day ?? newItemDate(view)}
        scope={role === 'owner' ? scope : null}
        leads={leads || []}
        presetClient={form.item && !draft ? null : presetClient ?? null}
        draft={draft}
        onNewClient={onNewClient}
        onCancel={() => setForm(null)}
        onDeleted={() => {
          // Avisos (notificações): desmarca o do compromisso apagado
          syncReminders();
          onChanged();
          setForm(null);
        }}
        onSaved={item => {
          Repo.saveAgendaItem(item);
          syncReminders();
          onChanged();
          if (day) setDay(item.date);
          setView(monthOf(item.date));
          // Mostra a agenda em que o compromisso ficou
          setScope(scopeOf(item));
          setForm(null);
        }}
      />
    );
  }

  // Calendário: a barrinha no topo é uma gaveta (puxar para baixo volta ao teclado)
  return (
    <View style={{ flex: 1 }}>
      {onCollapse && <ResizeHandle id="agenda" mode="drawer" onCollapse={onCollapse} />}
      <AgendaCalendar
        agenda={agenda}
        scope={role ? scope : null}
        onScope={setScope}
        canAdd={!(role === 'member' && scope === 'team')}
        leads={leads || []}
        day={day}
        onSelectDay={iso => setDay(d => (d === iso ? null : iso))}
        onMonth={() => setDay(null)}
        view={view}
        onViewChange={v => {
          // Outro mês: volta para a lista do mês inteiro
          setView(v);
          setDay(null);
        }}
        onClose={onClose}
        onNew={() => setForm({ item: null })}
        onEdit={item => setForm({ item })}
        onToggle={item => {
          Repo.saveAgendaItem({ ...item, done: !item.done });
          syncReminders();
          onChanged();
        }}
        onInsert={onInsert}
        onReorder={list => {
          Repo.reorderAgenda(list);
          onChanged();
        }}
      />
    </View>
  );
}

type ListTab = 'month' | AgendaGroup;

function AgendaCalendar({
  agenda = [],
  scope,
  onScope,
  canAdd,
  leads = [],
  day,
  onSelectDay,
  onMonth,
  view,
  onViewChange,
  onClose,
  onNew,
  onEdit,
  onToggle,
  onInsert,
  onReorder,
}: {
  agenda: ScheduleItem[];
  /** A aba aberta; null = conta sem equipe (uma agenda só, sem abas). */
  scope: AgendaScope | null;
  onScope: (scope: AgendaScope) => void;
  /** Funcionário na agenda da equipe: só para ver. */
  canAdd: boolean;
  leads: CRMLead[];
  day: string | null;
  onSelectDay: (iso: string) => void;
  onMonth: () => void;
  view: ReturnType<typeof monthOf>;
  onViewChange: (v: ReturnType<typeof monthOf>) => void;
  onClose: () => void;
  onNew: () => void;
  onEdit: (item: ScheduleItem) => void;
  onToggle: (item: ScheduleItem) => void;
  onInsert: (text: string) => void;
  /** Segurou e arrastou: os compromissos da tela na ordem nova. */
  onReorder: (items: ScheduleItem[]) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const safeAgenda = agenda || [];
  const busy = useMemo(() => busyDays(safeAgenda), [safeAgenda]);
  /** Compromisso da empresa: tocar só abre o texto inteiro. */
  const [openId, setOpenId] = useState<string | null>(null);
  // Mês (tudo do mês), Reuniões e Tarefas (do dia tocado, ou do mês sem dia escolhido)
  const [tab, setTab] = useState<ListTab>('month');
  // Por dia e hora, ou na ordem que a pessoa escolheu arrastando
  const ordered = useMemo(() => orderAgenda(safeAgenda), [safeAgenda]);
  const monthPrefix = `${view.year}-${String(view.month + 1).padStart(2, '0')}-`;
  const monthItems = ordered.filter(i => i.date.startsWith(monthPrefix));
  const listed = day ? itemsOn(ordered, day) : monthItems;
  const countOf = (group: AgendaGroup) => listed.filter(i => groupOf(i) === group).length;
  const count: Record<ListTab, number> = { month: monthItems.length, meeting: countOf('meeting'), task: countOf('task'), other: countOf('other') };
  const shown = tab === 'month' ? monthItems : listed.filter(i => groupOf(i) === tab);
  const empty = !canAdd
    ? t('Nada por aqui. Quem marca na agenda da equipe é a conta principal.')
    : tab === 'month'
      ? t('Nada neste mês. Toque em "Novo" para agendar.')
      : tab === 'other'
        ? t('Nada com etiqueta própria aqui.')
        : day
        ? tab === 'task'
          ? t('Nenhuma tarefa neste dia. Toque em "Novo" para agendar.')
          : t('Nenhuma reunião neste dia. Toque em "Novo" para agendar.')
        : tab === 'task'
          ? t('Nenhuma tarefa neste mês. Toque em "Novo" para agendar.')
          : t('Nenhuma reunião neste mês. Toque em "Novo" para agendar.');

  /** WhatsApp do compromisso (o digitado ou o do cliente do CRM). */
  const phoneOf = (item: ScheduleItem) => item.clientPhone || (item.clientId ? leads.find(l => l.id === item.clientId)?.phone : undefined);

  /** Abre a conversa com a mensagem do compromisso (sem WhatsApp: a mensagem entra no campo). */
  const sendMessage = (item: ScheduleItem) => {
    const message = messageFor(item);
    const link = whatsappLink(phoneOf(item), message);
    if (link) KeyboardBridge.openUrl(link).catch(() => onInsert(message));
    else onInsert(message);
  };

  const TABS: Array<{ key: ListTab; label: string }> = [
    { key: 'month', label: t('Mês') },
    // "Outros" só para quem usa etiquetas próprias
    ...AGENDA_GROUPS.filter(g => g !== 'other' || tab === 'other' || safeAgenda.some(i => i.tag)).map(g => ({ key: g, label: t(GROUP_LABEL[g]) })),
  ];

  return (
    <View style={styles.flex}>
      <Header title={t('Agenda')} onBack={onClose} actionLabel={canAdd ? t('Novo') : undefined} onAction={onNew} />
      {scope ? <ScopeTabs value={scope} onChange={onScope} /> : null}
      <ReorderFlatList
        data={shown}
        onReorder={onReorder}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="always"
        ListHeaderComponent={
          <View style={styles.calendarBox}>
            <MonthCalendar
              view={view}
              onViewChange={onViewChange}
              selected={day ?? ''}
              onSelect={iso => {
                onSelectDay(iso);
                // Tocou num dia estando em "Mês": abre a lista que tem algo naquele dia
                if (tab === 'month') setTab(AGENDA_GROUPS.find(g => itemsOn(safeAgenda, iso).some(i => groupOf(i) === g)) ?? 'meeting');
              }}
              busy={busy}
              compact
            />
            <View style={styles.scopeRow}>
              <Text style={styles.dayTitle} numberOfLines={1}>
                {day && tab !== 'month' ? formatDayLong(day) : `${monthName(view.month)} ${view.year}`}
              </Text>
            </View>
            {/* Abas: Mês, Reuniões, Tarefas e Outros (com quantos há) */}
            <View style={styles.tabs}>
              {TABS.map(({ key, label }) => {
                const on = tab === key;
                return (
                  <Pressable
                    key={key}
                    testID={`agenda-tab-${key}`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    style={[styles.tab, on && styles.tabOn]}
                    onPress={() => {
                      setTab(key);
                      // "Mês": o mês inteiro (sai do dia escolhido)
                      if (key === 'month') onMonth();
                    }}>
                    <Text style={[styles.tabText, TABS.length > 3 && styles.tabTextTight, on && styles.tabTextOn]} numberOfLines={1}>
                      {label} ({count[key]})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>{empty}</Text>}
        renderRow={(item, lift) => {
          // Com WhatsApp: o ícone abre a conversa já com a mensagem do compromisso
          const phone = phoneOf(item);
          const chat = whatsappLink(phone);
          return (
            <View style={[styles.item, item.done && styles.itemDone]}>
              <Pressable
                disabled={item.fromCompany}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: item.done }}
                hitSlop={8}
                style={[styles.check, item.done && styles.checkOn]}
                onPress={() => onToggle(item)}>
                {item.done && <Icon name="check" size={14} color={colors.onPrimary} />}
              </Pressable>
              <Pressable {...lift} style={styles.flex} onPress={() => (item.fromCompany ? setOpenId(id => (id === item.id ? null : item.id)) : onEdit(item))}>
                <Text style={[styles.itemTitle, item.done && styles.itemTitleDone]} numberOfLines={openId === item.id ? undefined : 1}>
                  {item.title}
                </Text>
                <Text style={styles.itemMeta} numberOfLines={openId === item.id ? undefined : 1}>
                  {item.fromCompany ? `${t('Da empresa')} · ` : ''}
                  {day && tab !== 'month' ? '' : `${formatDayShort(item.date)} · `}
                  {item.time ? formatClock(item.time) : t('Dia todo')}
                  {tab === 'month' || tab === 'other' ? ` · ${kindLabel(item)}` : ''}
                  {item.clientName ? ` · ${item.clientName}` : ''}
                  {item.clientPhone && !chat ? ` · ${item.clientPhone}` : ''}
                </Text>
                {/* O assunto embaixo do horário: para saber do que se trata */}
                {item.notes ? (
                  <Text style={styles.itemNotes} numberOfLines={openId === item.id ? undefined : 1}>
                    {item.notes}
                  </Text>
                ) : null}
              </Pressable>
              {chat ? (
                <Pressable
                  testID={`agenda-${item.id}-whatsapp`}
                  accessibilityRole="link"
                  accessibilityLabel={t('Conversar no WhatsApp')}
                  hitSlop={6}
                  style={styles.chat}
                  onPress={() => sendMessage(item)}>
                  <Icon name="whatsapp" size={18} color={colors.primaryText} />
                </Pressable>
              ) : null}
              {/* Sem WhatsApp: a mensagem entra direto na conversa aberta */}
              {!chat && !item.done && !item.fromCompany && (item.kind === 'meeting' || item.message) ? (
                <Pressable accessibilityLabel={t('Enviar mensagem')} style={styles.send} onPress={() => sendMessage(item)}>
                  <Icon name="respostas" size={16} color={colors.primaryText} />
                  <Text style={styles.sendText}>{t('Enviar')}</Text>
                </Pressable>
              ) : null}
            </View>
          );
        }}
      />
    </View>
  );
}

/** "Privada" e "Da equipe": no alto da Agenda e, no cadastro, onde o compromisso fica. */
function ScopeTabs({ value, onChange, inForm }: { value: AgendaScope; onChange: (scope: AgendaScope) => void; inForm?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.scopes, inForm && styles.scopesInForm]} accessibilityRole={inForm ? 'radiogroup' : 'tablist'}>
      {AGENDA_SCOPES.map(s => {
        const on = s === value;
        return (
          <Pressable
            key={s}
            testID={`agenda-${inForm ? 'in' : 'scope'}-${s}`}
            accessibilityRole={inForm ? 'radio' : 'tab'}
            accessibilityState={{ selected: on }}
            style={[styles.scope, on && styles.scopeOn]}
            onPress={() => onChange(s)}>
            <Icon name={s === 'team' ? 'clientes' : 'escudo'} size={15} color={on ? colors.primaryText : colors.textMuted} />
            <Text style={[styles.scopeText, on && styles.scopeTextOn]} numberOfLines={1}>
              {t(SCOPE_LABEL[s])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const NEW_TAG: FormFieldSpec = { key: 'newTag', label: 'Nova etiqueta', placeholder: 'Ex.: Médico, Aniversário, Viagem' };
const TITLE: FormFieldSpec = { key: 'title', label: 'Título', placeholder: 'Ex.: Reunião de apresentação' };
const PHONE: FormFieldSpec = { key: 'clientPhone', label: 'WhatsApp', placeholder: 'Ex.: +55 11 99999-9999', kind: 'phone' };
const NOTES: FormFieldSpec = { key: 'notes', label: 'Assunto', placeholder: 'Opcional' };
const MESSAGE: FormFieldSpec = {
  key: 'message',
  label: 'Mensagem para o cliente (opcional)',
  placeholder: 'O que vai no WhatsApp ao tocar em conversar',
  kind: 'multiline',
};

function AgendaForm({
  item,
  date: initialDate,
  scope,
  leads,
  presetClient,
  draft,
  onNewClient,
  onCancel,
  onDeleted,
  onSaved,
}: {
  item: ScheduleItem | null;
  date: string;
  /** Conta principal: a agenda aberta, onde o compromisso novo entra. null = sem equipe. */
  scope: AgendaScope | null;
  leads: CRMLead[];
  presetClient: CRMLead | null;
  /** Voltou do "Novo" cliente: o cadastro como estava. */
  draft: AgendaDraft | null;
  onNewClient?: () => void;
  onCancel: () => void;
  onDeleted: () => void;
  onSaved: (item: ScheduleItem) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const [choice, setChoice] = useState<KindChoice>(draft?.choice ?? { kind: item?.kind ?? 'meeting', tag: item?.tag });
  const [addingTag, setAddingTag] = useState(false);
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState<string>(draft?.time ?? item?.time ?? '');
  // Voltou do CRM com o cliente novo: ele já vem escolhido
  const [clientId, setClientId] = useState<string>(presetClient?.id ?? draft?.clientId ?? item?.clientId ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Compromisso antigo sem o campo: sem aviso; novo: o padrão (30 min antes)
  const [reminder, setReminder] = useState<ReminderOption>(draft?.reminder ?? (item ? item.reminder ?? 'none' : DEFAULT_REMINDER));
  const [reminderAt, setReminderAt] = useState<string | undefined>(draft ? draft.reminderAt : item?.reminderAt);
  const [team, setTeam] = useState(draft?.team ?? (item ? !!item.team : scope === 'team'));
  const client = leads.find(l => l.id === clientId) ?? (presetClient && presetClient.id === clientId ? presetClient : undefined);
  // WhatsApp só com cliente escolhido (ou num compromisso antigo que já tinha número)
  const showPhone = !!client || !!item?.clientPhone || !!draft?.values.clientPhone;
  const fields = useMemo(() => [TITLE, ...(showPhone ? [PHONE] : []), NOTES, MESSAGE, ...(addingTag ? [NEW_TAG] : [])], [showPhone, addingTag]);
  const form = useKeyboardForm(fields, {
    // Sem título ainda e com cliente (do "Agendar" ou do "Novo"): "Reunião com Ana"
    title: draft?.values.title || item?.title || (presetClient ? t('Reunião com {clientName}', { clientName: presetClient.clientName }) : ''),
    clientPhone: (presetClient && presetClient.id === clientId ? presetClient.phone : undefined) ?? draft?.values.clientPhone ?? item?.clientPhone ?? '',
    notes: draft?.values.notes ?? item?.notes ?? '',
    message: draft?.values.message ?? item?.message ?? '',
    newTag: '',
  });
  // O campo da etiqueta entra na lista de campos só na próxima renderização
  useEffect(() => {
    if (addingTag) form.setActive('newTag');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addingTag]);
  const closeTag = () => {
    form.setValue('newTag', '');
    setAddingTag(false);
    form.setActive('title');
  };
  const confirmTag = () => {
    const created = createKind(form.values.newTag ?? '');
    if (created) setChoice(created);
    closeTag();
  };
  const title = form.values.title.trim();
  const chatLink = whatsappLink(form.values.clientPhone?.trim());

  const pickClient = (id: string) => {
    // Tocar no escolhido tira a escolha (cliente é opcional)
    const next = id === clientId ? '' : id;
    setClientId(next);
    const lead = leads.find(l => l.id === next);
    // O WhatsApp vem do cliente (trocou de cliente: troca o número)
    form.setValue('clientPhone', lead?.phone ?? '');
    if (!next && form.active === 'clientPhone') form.setActive('title');
  };

  const newClient = () => {
    // Guarda o cadastro como está: volta do CRM com o cliente novo já escolhido
    agendaDraft = { item, choice, date, time, clientId, reminder, reminderAt, team, values: { ...form.values } };
    onNewClient?.();
  };

  const save = () => {
    if (!title) return;
    // Digitou a etiqueta e salvou direto, sem tocar em "Adicionar"
    const { kind, tag } = createKind(form.values.newTag ?? '') ?? choice;
    onSaved({
      id: item?.id ?? newAgendaId(),
      kind,
      tag,
      title,
      date,
      time: time || undefined,
      clientId: client?.id,
      clientName: client?.clientName,
      clientPhone: (showPhone ? form.values.clientPhone?.trim() : '') || client?.phone || undefined,
      // Google Meet desligado por enquanto: só preserva o link de compromissos antigos
      meetUrl: item?.meetUrl,
      notes: form.values.notes.trim() || undefined,
      message: form.values.message?.trim() || undefined,
      reminder,
      reminderAt: reminder === 'custom' ? reminderAt : undefined,
      done: item?.done ?? false,
      team,
    });
  };

  const field = (f: FormFieldSpec) => (
    <KeyboardFormField key={f.key} spec={f} value={form.values[f.key] ?? ''} active={form.active === f.key} onPress={() => form.setActive(f.key)} {...form.caretProps(f.key)} />
  );

  return (
    <View style={styles.flex}>
      <Header title={item ? t('Editar compromisso') : t('Novo compromisso')} onBack={onCancel} actionLabel={t('Salvar')} onAction={save} disabled={!title} />
      <ScrollView style={styles.flex} contentContainerStyle={styles.form} keyboardShouldPersistTaps="always">
        {/* Em qual agenda fica (compacto: o título precisa aparecer sem rolar) */}
        {scope ? <ScopeTabs inForm value={team ? 'team' : 'mine'} onChange={s => setTeam(s === 'team')} /> : null}

        {/* Reunião, tarefa ou uma etiqueta da pessoa ("+" cria) */}
        <KindPicker value={choice} onChange={setChoice} adding={addingTag} onAdd={() => (addingTag ? closeTag() : setAddingTag(true))} />
        {addingTag ? (
          <View style={styles.newTag}>
            <View style={styles.flex}>{field(NEW_TAG)}</View>
            <Pressable
              testID="agenda-tag-confirm"
              accessibilityRole="button"
              disabled={!form.values.newTag?.trim()}
              style={[styles.newClient, styles.confirmTag, !form.values.newTag?.trim() && styles.itemDone]}
              onPress={confirmTag}>
              <Text style={styles.newClientText}>{t('Adicionar')}</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Cliente (opcional): "Novo" abre o cadastro do CRM; tocar no escolhido tira */}
        <Text style={styles.section}>{t('Cliente')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="always" contentContainerStyle={styles.clients}>
          {onNewClient ? (
            <Pressable testID="agenda-new-client" accessibilityRole="button" style={styles.newClient} onPress={newClient}>
              <Icon name="adicionar" size={14} color={colors.onPrimary} />
              <Text style={styles.newClientText}>{t('Novo')}</Text>
            </Pressable>
          ) : null}
          {leads.map(l => {
            const on = l.id === clientId;
            return (
              <Pressable
                key={l.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                style={[styles.clientChip, on && styles.clientChipOn]}
                onPress={() => pickClient(l.id)}>
                <Text style={[styles.clientText, on && styles.clientTextOn]} numberOfLines={1}>
                  {l.clientName}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {field(TITLE)}
        {showPhone ? (
          <>
            {field(PHONE)}
            {/* O número vira o link da conversa (tocar abre o WhatsApp) */}
            {form.values.clientPhone?.trim() ? (
              chatLink ? (
                <Pressable accessibilityRole="link" style={styles.chatHint} onPress={() => KeyboardBridge.openUrl(chatLink).catch(() => {})}>
                  <Icon name="whatsapp" size={14} color={colors.primaryText} />
                  <Text style={styles.chatHintText} numberOfLines={1}>
                    {t('Link da conversa: {link}', { link: chatLink.replace('https://', '') })}
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.hintError}>{t('Número incompleto: inclua o DDD.')}</Text>
              )
            ) : null}
          </>
        ) : null}
        {field(NOTES)}
        {field(MESSAGE)}

        {/* Dia: setas para trocar sem abrir outro calendário */}
        <View style={styles.dateRow}>
          <Pressable accessibilityLabel={t('Dia anterior')} hitSlop={8} style={styles.dateNav} onPress={() => setDate(d => addDays(d, -1))}>
            <Icon name="voltar" size={18} color={colors.text} />
          </Pressable>
          <Text style={styles.dateText}>{formatDayLong(date)}</Text>
          <Pressable accessibilityLabel={t('Próximo dia')} hitSlop={8} style={styles.dateNav} onPress={() => setDate(d => addDays(d, 1))}>
            <Icon name="avancar" size={18} color={colors.text} />
          </Pressable>
        </View>

        <Text style={styles.section}>{t('Horário')}</Text>
        <TimeField value={time} onChange={setTime} start={() => suggestedTime(date)} />

        {/* Aviso (notificação) antes do compromisso */}
        <Text style={styles.section}>{t('Avisar')}</Text>
        <ReminderPicker
          value={reminder}
          at={reminderAt}
          date={date}
          onChange={(v, at) => {
            setReminder(v);
            setReminderAt(at);
          }}
        />

        {item && (
          <Pressable
            style={styles.deleteBtn}
            onPress={() => {
              if (!confirmDelete) return setConfirmDelete(true);
              Repo.deleteAgendaItem(item.id);
              onDeleted();
            }}>
            <Text style={styles.deleteText}>{confirmDelete ? t('Toque de novo para excluir') : t('Excluir compromisso')}</Text>
          </Pressable>
        )}
      </ScrollView>
      <KeyboardFormKeys sink={form.sink} activeKey={form.active} />
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  list: { paddingHorizontal: spacing.md, paddingBottom: spacing.lg, gap: spacing.sm },
  calendarBox: { backgroundColor: colors.surface, ...glassBorder(colors), borderRadius: radius.lg, padding: spacing.sm, marginBottom: spacing.xs },
  dayTitle: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  scopeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, paddingTop: spacing.sm, minHeight: 28 },
  scopes: {
    flexDirection: 'row',
    gap: 4,
    padding: 3,
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
  },
  scopesInForm: { marginHorizontal: 0, marginBottom: 0 },
  // A borda existe nas duas: só a cor muda ao trocar de aba
  scope: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  scopeOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  scopeText: { fontSize: 14, fontWeight: '600', color: colors.textMuted },
  scopeTextOn: { color: colors.primaryText },
  tabs: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.sm, padding: 3, borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  tab: { flex: 1, minHeight: 32, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  tabOn: { backgroundColor: colors.primary },
  tabText: { fontSize: 13, fontWeight: '600', color: colors.textMuted },
  tabTextTight: { fontSize: 12 },
  tabTextOn: { color: colors.onPrimary },
  empty: { fontSize: 13, color: colors.textMuted, textAlign: 'center', paddingVertical: spacing.lg },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    borderRadius: radius.md,
    padding: spacing.md,
    minHeight: touchTarget + 12,
  },
  itemDone: { opacity: 0.6 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  itemTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  itemTitleDone: { textDecorationLine: 'line-through' },
  itemMeta: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  itemNotes: { fontSize: 12, color: colors.text, marginTop: 2 },
  chat: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  chatHint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.xs },
  chatHintText: { flex: 1, fontSize: 12, color: colors.primaryText },
  hintError: { fontSize: 12, color: colors.danger, paddingHorizontal: spacing.xs },
  send: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    minHeight: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.primarySoft,
  },
  sendText: { fontSize: 12, fontWeight: '600', color: colors.primaryText },
  form: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md, gap: spacing.sm },
  section: { fontSize: 12, fontWeight: '600', color: colors.textMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginTop: spacing.xs },
  // Reunião / Tarefa: um bloco à parte, centralizado e em destaque
  newTag: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  confirmTag: { minHeight: 44, borderRadius: radius.md },
  clients: { gap: 6, alignItems: 'center', paddingRight: spacing.md },
  newClient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.primary,
  },
  newClientText: { fontSize: 13, fontWeight: '700', color: colors.onPrimary },
  clientChip: {
    minHeight: 34,
    maxWidth: 180,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  clientChipOn: { backgroundColor: colors.primarySoft },
  clientText: { fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  clientTextOn: { color: colors.primaryText, fontWeight: '600' },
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
  dateNav: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  dateText: { fontSize: 15, fontWeight: '600', color: colors.text },
  deleteBtn: { alignSelf: 'center', padding: spacing.md },
  deleteText: { fontSize: 14, fontWeight: '600', color: colors.danger },
}));
