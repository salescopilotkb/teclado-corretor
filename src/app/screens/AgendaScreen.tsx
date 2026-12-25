/**
 * Agenda no app — o mesmo calendário do teclado (mesmos compromissos).
 * Tela principal: calendário + compromissos do dia; cadastro em submenu.
 * Com equipe: duas abas no alto, a agenda privada e a da equipe (src/agenda/scope.ts).
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Linking, Pressable, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { AGENDA_GROUPS, addDays, busyDays, confirmationMessage, formatDayLong, groupOf, itemsOn, kindLabel, newAgendaId, suggestedTime, todayISO } from '../../agenda/agenda';
import { AGENDA_SCOPES, SCOPE_HINT, SCOPE_LABEL, scopeOf, useAgendaRole } from '../../agenda/scope';
import type { AgendaScope } from '../../agenda/scope';
import { DEFAULT_REMINDER, ensureReminderPermission } from '../../agenda/reminders';
import { phoneInputDigits, whatsappLink } from '../../crm/crm';
import { orderAgenda } from '../../storage/order';
import { Repo } from '../../storage/storage';
import type { CRMLead, ReminderOption, ScheduleItem } from '../../types';
import { Icon } from '../../keyboard/components/Icon';
import { ChoiceRow } from '../../keyboard/components/KeyboardForm';
import { KindPicker, createKind } from '../../keyboard/components/KindPicker';
import type { KindChoice } from '../../keyboard/components/KindPicker';
import { MonthCalendar, monthOf } from '../../keyboard/components/MonthCalendar';
import { glassField, glassSelected } from '../components/GlassBits';
import { ReminderPicker } from '../../keyboard/components/ReminderPicker';
import { TimeField } from '../../keyboard/components/TimeWheel';
import { makeStyles, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { Button, Card, CardText, CardTitle, Page, ScreenTitle, SubHeader } from '../components/ui';
import { CompanyBadge } from '../components/TeamShare';
import { useStoredList } from '../hooks/useStoredList';
import { DESKTOP_PANEL } from '../../config/panel';
import { t } from '../../i18n';
import { formatClock } from '../../i18n/clock';

interface Props {
  /** Veio da ficha do cliente ("Agendar"): abre o cadastro já com ele. */
  presetClientId?: string | null;
}

// Funcionário: os compromissos que a conta principal mostra para a equipe entram junto
const readAgenda = () => Repo.getAllAgenda();

export function AgendaScreen({ presetClientId }: Props) {
  const [all, reload] = useStoredList(readAgenda);
  const role = useAgendaRole();
  const [scope, setScope] = useState<AgendaScope>('mine');
  const agenda = useMemo(() => (role ? all.filter(a => scopeOf(a) === scope) : all), [all, role, scope]);
  const [selected, setSelected] = useState(todayISO());
  const [view, setView] = useState(() => monthOf(todayISO()));
  const [form, setForm] = useState<{ item: ScheduleItem | null } | null>(() => (presetClientId ? { item: null } : null));
  const busy = useMemo(() => busyDays(agenda), [agenda]);
  // Avisos marcados (ex.: pelo teclado) e a permissão nunca pedida: pede ao abrir a Agenda
  useEffect(() => {
    ensureReminderPermission(false, askExactAlarm).catch(() => {});
  }, []);

  if (form) {
    return (
      <AgendaForm
        item={form.item}
        date={form.item?.date ?? selected}
        scope={role === 'owner' ? scope : null}
        leads={Repo.getAllCRM()}
        presetClientId={form.item ? null : presetClientId ?? null}
        onBack={() => setForm(null)}
        onSave={item => {
          Repo.saveAgendaItem(item);
          // Com aviso: pede a permissão de notificação (o celular só pergunta uma vez)
          if (item.reminder && item.reminder !== 'none') ensureReminderPermission(true, askExactAlarm).catch(() => {});
          reload();
          setSelected(item.date);
          setView(monthOf(item.date));
          // Mostra a agenda em que o compromisso ficou
          setScope(scopeOf(item));
          setForm(null);
        }}
        onDelete={id => {
          Repo.deleteAgendaItem(id);
          reload();
          setForm(null);
        }}
      />
    );
  }

  // Reuniões primeiro, depois as tarefas e as outras etiquetas; em cada grupo, pela hora (dia todo antes)
  // (ou na ordem que a pessoa escolheu arrastando no teclado)
  const dayItems = itemsOn(orderAgenda(agenda), selected).sort((x, y) => AGENDA_GROUPS.indexOf(groupOf(x)) - AGENDA_GROUPS.indexOf(groupOf(y)));
  return (
    <Page>
      <ScreenTitle icon="calendario" title={t('Agenda')} subtitle={t('Reuniões e tarefas, também no teclado.')} />
      {role ? <ScopeTabs value={scope} onChange={setScope} /> : null}
      {/* No painel do computador, o mês e o dia ficam lado a lado */}
      <Columns>
        <Card>
          <MonthCalendar view={view} onViewChange={setView} selected={selected} onSelect={setSelected} busy={busy} />
        </Card>
        <Card>
          <CardTitle>{formatDayLong(selected)}</CardTitle>
          {dayItems.length === 0 ? <CardText>{t('Nada marcado neste dia.')}</CardText> : null}
          {dayItems.map(item => (
            <AgendaRow
              key={item.id}
              item={item}
              leads={Repo.getAllCRM()}
              onToggle={() => {
                Repo.saveAgendaItem({ ...item, done: !item.done });
                reload();
              }}
              onPress={() => (item.fromCompany ? showCompanyItem(item) : setForm({ item }))}
            />
          ))}
          {/* Na agenda da equipe, só a conta principal marca */}
          {role === 'member' && scope === 'team' ? (
            <CardText>{t('Quem marca aqui é a conta principal.')}</CardText>
          ) : (
            <Button label={t('Novo compromisso')} icon="adicionar" onPress={() => setForm({ item: null })} />
          )}
        </Card>
      </Columns>
    </Page>
  );
}

/** Celular: um embaixo do outro. Painel do computador, com largura: lado a lado. */
function Columns({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  if (!DESKTOP_PANEL || width < 1000) return <>{children}</>;
  return (
    <View style={styles.columns}>
      {React.Children.map(children, child => (
        <View style={styles.column}>{child}</View>
      ))}
    </View>
  );
}

/** "Privada" e "Da equipe": no alto da Agenda e, no cadastro, onde o compromisso fica. */
function ScopeTabs({ value, onChange, inForm }: { value: AgendaScope; onChange: (scope: AgendaScope) => void; inForm?: boolean }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={styles.scopes} accessibilityRole={inForm ? 'radiogroup' : 'tablist'}>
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
            <Icon name={s === 'team' ? 'clientes' : 'escudo'} size={17} color={on ? colors.primaryText : colors.textMuted} />
            <Text style={[styles.scopeText, on && styles.scopeTextOn]} numberOfLines={1}>
              {t(SCOPE_LABEL[s])}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Compromisso da empresa: só para ver (quem muda é a conta principal). */
function showCompanyItem(item: ScheduleItem) {
  const lines = [`${formatDayLong(item.date)}${item.time ? ` · ${formatClock(item.time)}` : t(' · dia todo')}`, item.clientName, item.notes, t('Da empresa: só a empresa muda ou exclui.')];
  Alert.alert(item.title, lines.filter(Boolean).join('\n'));
}

/** Android 12+ sem "Alarmes e lembretes": o aviso pode atrasar uns minutos. Oferece ligar. */
function askExactAlarm(onAllow: () => void) {
  Alert.alert(t('Avisos na hora certa'), t('Para o aviso da agenda tocar no minuto exato, permita "Alarmes e lembretes" para o KEYCON.'), [
    { text: t('Agora não'), style: 'cancel' },
    { text: t('Permitir'), onPress: onAllow },
  ]);
}

function AgendaRow({
  item,
  leads = [],
  onToggle,
  onPress,
}: {
  item: ScheduleItem;
  leads?: CRMLead[];
  onToggle: () => void;
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();

  // WhatsApp do compromisso (o digitado ou o do cliente do CRM)
  const phone = item.clientPhone || (item.clientId ? leads.find(l => l.id === item.clientId)?.phone : undefined);
  /** Com WhatsApp: o ícone abre direto a conversa com a pessoa (como no CRM). */
  const chat = whatsappLink(phone);
  const openChat = () => {
    // Com a mensagem escrita para o compromisso (se houver)
    const withText = item.message?.trim() ? whatsappLink(phone, item.message.trim()) : chat;
    if (withText) Linking.openURL(withText).catch(() => Alert.alert(t('Erro'), t('Não foi possível abrir o WhatsApp.')));
  };

  const handleConfirm = () => {
    // A mensagem escrita para o compromisso; sem ela, a confirmação de sempre
    const message = item.message?.trim() || confirmationMessage(item);
    const link = whatsappLink(phone, message);
    if (link) {
      Linking.openURL(link).catch(() => {
        Alert.alert(t('Erro'), t('Não foi possível abrir o WhatsApp.'));
      });
    } else {
      Alert.alert(
        t('WhatsApp não informado'),
        t('Adicione o número de WhatsApp do cliente no compromisso para enviar a confirmação direta.')
      );
    }
  };

  return (
    <View style={[styles.row, item.done && styles.rowDone]}>
      {/* Da empresa: marcar como feito é da conta principal */}
      <Pressable
        disabled={item.fromCompany}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: item.done }}
        hitSlop={8}
        style={[styles.check, item.done && styles.checkOn]}
        onPress={onToggle}>
        {item.done && <Icon name="check" size={14} color={colors.onPrimary} />}
      </Pressable>
      <View style={styles.rowBody}>
        <Pressable onPress={onPress}>
          <Text style={[styles.rowTitle, item.done && styles.rowTitleDone]} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={2}>
            {kindLabel(item)}
            {item.time ? ` · ${formatClock(item.time)}` : t(' · dia todo')}
            {item.clientName ? ` · ${item.clientName}` : ''}
            {item.clientPhone && !chat ? ` · ${item.clientPhone}` : ''}
          </Text>
          {item.fromCompany ? <CompanyBadge /> : null}
          {/* O assunto embaixo do horário: para saber do que se trata */}
          {item.notes ? (
            <Text style={styles.rowNotes} numberOfLines={2}>
              {item.notes}
            </Text>
          ) : null}
        </Pressable>
        {/* Embaixo do texto: ao lado, ele ficava espremido em tela estreita */}
        {chat || (item.kind === 'meeting' && !item.done && !item.fromCompany) ? (
          <View style={styles.rowActions}>
            {chat ? (
              <Pressable
                testID={`agenda-${item.id}-whatsapp`}
                accessibilityRole="link"
                accessibilityLabel={t('Conversar no WhatsApp')}
                hitSlop={6}
                style={styles.chat}
                onPress={openChat}>
                <Icon name="whatsapp" size={20} color={colors.primaryText} />
              </Pressable>
            ) : null}
            {item.kind === 'meeting' && !item.done && !item.fromCompany && (
              <Pressable accessibilityLabel={t('Enviar confirmação')} style={styles.send} onPress={handleConfirm}>
                <Icon name="respostas" size={16} color={colors.primaryText} />
                <Text style={styles.sendText}>{t('Confirmar')}</Text>
              </Pressable>
            )}
          </View>
        ) : null}
      </View>
      <Icon name="avancar" size={18} color={colors.textMuted} />
    </View>
  );
}

function AgendaForm({
  item,
  date: initialDate,
  scope,
  leads,
  presetClientId,
  onBack,
  onSave,
  onDelete,
}: {
  item: ScheduleItem | null;
  date: string;
  /** Conta principal: a agenda aberta, onde o compromisso novo entra. null = sem equipe. */
  scope: AgendaScope | null;
  leads: CRMLead[];
  presetClientId: string | null;
  onBack: () => void;
  onSave: (item: ScheduleItem) => void;
  onDelete: (id: string) => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  const preset = leads.find(l => l.id === presetClientId);
  const [choice, setChoice] = useState<KindChoice>({ kind: item?.kind ?? 'meeting', tag: item?.tag });
  /** Nome da etiqueta nova; null = campo fechado. */
  const [newTag, setNewTag] = useState<string | null>(null);
  const [title, setTitle] = useState(item?.title ?? (preset ? `Reunião com ${preset.clientName}` : ''));
  const [clientPhone, setClientPhone] = useState(item?.clientPhone ?? preset?.phone ?? '');
  const [notes, setNotes] = useState(item?.notes ?? '');
  const [message, setMessage] = useState(item?.message ?? '');
  const chatLink = whatsappLink(clientPhone.trim());
  const [date, setDate] = useState(initialDate);
  const [time, setTime] = useState(item?.time ?? '');
  const [clientId, setClientId] = useState(item?.clientId ?? preset?.id ?? '');
  // Compromisso antigo sem o campo: sem aviso; novo: o padrão (30 min antes)
  const [reminder, setReminder] = useState<ReminderOption>(item ? item.reminder ?? 'none' : DEFAULT_REMINDER);
  const [reminderAt, setReminderAt] = useState<string | undefined>(item?.reminderAt);

  const [team, setTeam] = useState(item ? !!item.team : scope === 'team');

  const confirmTag = () => {
    const created = createKind(newTag ?? '');
    if (created) setChoice(created);
    setNewTag(null);
  };

  const deleteTag = (tag: string) =>
    Alert.alert(t('Excluir etiqueta'), t('Excluir "{tag}" da lista? Os compromissos que já usam continuam com ela.', { tag }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Excluir'),
        style: 'destructive',
        onPress: () => {
          Repo.deleteAgendaTag(tag);
          setChoice(item?.tag === tag ? { ...choice } : { kind: 'meeting' });
        },
      },
    ]);

  const save = () => {
    if (!title.trim()) {
      Alert.alert(t('Atenção'), t('Dê um título ao compromisso.'));
      return;
    }
    const client = leads.find(l => l.id === clientId);
    // Digitou a etiqueta e salvou direto, sem tocar em "Adicionar"
    const { kind, tag } = createKind(newTag ?? '') ?? choice;
    onSave({
      id: item?.id ?? newAgendaId(),
      kind,
      tag,
      title: title.trim(),
      date,
      time: time || undefined,
      clientId: client?.id,
      clientName: client?.clientName,
      clientPhone: clientPhone.trim() || client?.phone || undefined,
      // Google Meet desligado por enquanto: só preserva o link de compromissos antigos
      meetUrl: item?.meetUrl,
      notes: notes.trim() || undefined,
      message: message.trim() || undefined,
      reminder,
      reminderAt: reminder === 'custom' ? reminderAt : undefined,
      done: item?.done ?? false,
      team,
    });
  };

  return (
    <Page>
      <SubHeader title={item ? t('Editar compromisso') : t('Novo compromisso')} onBack={onBack} />
      {scope ? (
        <Card>
          <CardTitle>{t('Em qual agenda?')}</CardTitle>
          <ScopeTabs inForm value={team ? 'team' : 'mine'} onChange={s => setTeam(s === 'team')} />
          <CardText>{t(SCOPE_HINT[team ? 'team' : 'mine'])}</CardText>
        </Card>
      ) : null}
      <Card>
        <KindPicker onCard value={choice} onChange={setChoice} adding={newTag !== null} onAdd={() => setNewTag(v => (v === null ? '' : null))} />
        {newTag !== null ? (
          <View style={styles.newTag}>
            <TextInput
              testID="agenda-tag-name"
              autoFocus
              style={[styles.input, styles.flex]}
              value={newTag}
              onChangeText={setNewTag}
              maxLength={24}
              placeholder={t('Ex.: Médico, Aniversário, Viagem')}
              placeholderTextColor={colors.textMuted}
              returnKeyType="done"
              onSubmitEditing={confirmTag}
            />
            <Pressable testID="agenda-tag-confirm" accessibilityRole="button" disabled={!newTag.trim()} style={[styles.newTagBtn, !newTag.trim() && styles.rowDone]} onPress={confirmTag}>
              <Text style={styles.sendText}>{t('Adicionar')}</Text>
            </Pressable>
          </View>
        ) : choice.tag && Repo.getAgendaTags().includes(choice.tag) ? (
          <Pressable testID="agenda-tag-delete" accessibilityRole="button" hitSlop={8} onPress={() => deleteTag(choice.tag!)}>
            <Text style={styles.deleteTag}>{t('Excluir a etiqueta "{tag}"', { tag: choice.tag })}</Text>
          </Pressable>
        ) : null}
        <TextInput style={styles.input} value={title} onChangeText={setTitle} placeholder={t('Título')} placeholderTextColor={colors.textMuted} />
        <TextInput
          style={styles.input}
          value={clientPhone}
          // Só números (e o "+" do DDI no começo): letras e símbolos não entram
          onChangeText={v => setClientPhone(phoneInputDigits(v))}
          placeholder={t('WhatsApp do cliente (opcional)')}
          placeholderTextColor={colors.textMuted}
          keyboardType="phone-pad"
        />
        {/* O número vira o link da conversa (tocar abre o WhatsApp) */}
        {clientPhone.trim() ? (
          chatLink ? (
            <Pressable
              accessibilityRole="link"
              style={styles.chatHint}
              onPress={() => Linking.openURL(chatLink).catch(() => Alert.alert(t('Erro'), t('Não foi possível abrir o WhatsApp.')))}>
              <Icon name="whatsapp" size={16} color={colors.primaryText} />
              <Text style={styles.chatHintText} numberOfLines={1}>
                {t('Link da conversa: {link}', { link: chatLink.replace('https://', '') })}
              </Text>
            </Pressable>
          ) : (
            <Text style={styles.hintError}>{t('Número incompleto: inclua o DDD.')}</Text>
          )
        ) : null}
        <TextInput
          style={[styles.input, styles.textArea]}
          value={notes}
          onChangeText={setNotes}
          placeholder={t('Assunto (opcional)')}
          placeholderTextColor={colors.textMuted}
          multiline
        />
        {/* Mensagem para o cliente: vai no WhatsApp ao tocar em conversar/confirmar */}
        <TextInput
          style={[styles.input, styles.textArea]}
          value={message}
          onChangeText={setMessage}
          placeholder={t('Mensagem para o cliente (opcional)')}
          placeholderTextColor={colors.textMuted}
          multiline
        />
      </Card>

      <Card>
        <CardTitle>{t('Dia e horário')}</CardTitle>
        <View style={styles.dateRow}>
          <Pressable accessibilityLabel={t('Dia anterior')} hitSlop={8} style={styles.dateNav} onPress={() => setDate(d => addDays(d, -1))}>
            <Icon name="voltar" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.dateText}>{formatDayLong(date)}</Text>
          <Pressable accessibilityLabel={t('Próximo dia')} hitSlop={8} style={styles.dateNav} onPress={() => setDate(d => addDays(d, 1))}>
            <Icon name="avancar" size={20} color={colors.text} />
          </Pressable>
        </View>
        <TimeField onCard rows={5} value={time} onChange={setTime} start={() => suggestedTime(date)} />
      </Card>

      <Card>
        <CardTitle>{t('Avisar')}</CardTitle>
        <ReminderPicker
          onCard
          value={reminder}
          at={reminderAt}
          date={date}
          onChange={(v, at) => {
            setReminder(v);
            setReminderAt(at);
          }}
        />
      </Card>

      {leads.length > 0 && (
        <Card>
          <CardTitle>{t('Cliente')}</CardTitle>
          <ChoiceRow
            onCard
            options={[{ value: '', label: t('Nenhum') }, ...leads.map(l => ({ value: l.id, label: l.clientName }))]}
            value={clientId}
            onChange={newId => {
              setClientId(newId);
              if (!clientPhone) {
                const lead = leads.find(l => l.id === newId);
                if (lead?.phone) setClientPhone(lead.phone);
              }
            }}
          />
        </Card>
      )}


      <Button label={t('Salvar')} onPress={save} />
      {item && (
        <Button
          label={t('Excluir compromisso')}
          variant="danger"
          onPress={() =>
            Alert.alert(t('Excluir compromisso'), t('Deseja excluir "{title}"?', { title: item.title }), [
              { text: t('Cancelar'), style: 'cancel' },
              { text: t('Excluir'), style: 'destructive', onPress: () => onDelete(item.id) },
            ])
          }
        />
      )}
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  column: { flex: 1 },
  newTag: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  newTagBtn: { minHeight: touchTarget, justifyContent: 'center', paddingHorizontal: spacing.lg, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  deleteTag: { fontSize: 13, fontWeight: '600', color: colors.textMuted, textDecorationLine: 'underline' },
  scopes: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: radius.md, ...glassField(colors) },
  scope: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 42, borderRadius: radius.sm },
  scopeOn: glassSelected(colors),
  scopeText: { fontSize: 15, fontWeight: '600', color: colors.textSecondary },
  scopeTextOn: { color: colors.primaryText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    ...glassField(colors),
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowDone: { opacity: 0.6 },
  rowBody: { flex: 1, gap: spacing.sm },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowTitleDone: { textDecorationLine: 'line-through' },
  rowMeta: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  rowNotes: { fontSize: 13, color: colors.text, marginTop: 2 },
  chat: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
  chatHint: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.xs },
  chatHintText: { flex: 1, fontSize: 12, color: colors.primaryText },
  hintError: { fontSize: 12, color: colors.danger, paddingHorizontal: spacing.xs },
  input: {
    ...glassField(colors),
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: touchTarget + 4,
    fontSize: 15,
  },
  textArea: { minHeight: 80, paddingTop: spacing.md, textAlignVertical: 'top' },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...glassField(colors),
    borderRadius: radius.md,
    minHeight: touchTarget + 4,
    paddingHorizontal: spacing.sm,
  },
  dateNav: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  dateText: { ...typography.button, color: colors.text },
  send: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radius.pill,
    backgroundColor: colors.primarySoft,
  },
  sendText: { fontSize: 12, fontWeight: '600', color: colors.primaryText },
}));
