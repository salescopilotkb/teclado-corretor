/**
 * Formulário dentro do teclado (cadastro de cliente, compromisso...).
 *
 * O teclado do sistema não pode ter TextInput: ele pegaria o foco e o campo
 * da conversa (WhatsApp) perderia o teclado. Então cada campo aqui é só um
 * "visor", e o teclado de letras do KEYCON escreve nele (TextSink).
 *
 * Como num campo de verdade: tocar entre as letras escolhe onde escrever, arrastar
 * o espaço anda com o cursor, segurar o campo mostra "Colar", e no texto longo
 * (descrição, mensagem) o ↵ pula linha.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { InputContext } from '../../native/KeyboardBridge';
import { isLiteMode } from '../utils/idle';
import { t } from '../../i18n';
import { makeStyles, radius, spacing, useColors } from '../theme';
import { TypingKeyboard } from './TypingKeyboard';
import type { TextSink } from './TypingKeyboard';

import { NO_AUTO_CAPS } from '../typing/typingContext';
import { phoneInputDigits } from '../../crm/crm';

/** Tipos de campo do Android: o teclado usa para maiúscula automática e sugestões. */
const INPUT_TYPE = {
  text: 0x1 | 0x4000, // frases com maiúscula
  multiline: 0x1 | 0x4000 | 0x20000, // texto longo (descrição)
  name: 0x1 | 0x2000, // cada palavra com maiúscula
  phone: 0x3,
  money: 0x2, // só números: o valor é montado como em maquininha
  // Busca: sem maiúscula automática, mas com o corretor (NO_AUTO_CAPS é do KEYCON, ver typingContext)
  search: 0x1 | NO_AUTO_CAPS,
  url: 0x1 | 0x10, // link: sem maiúscula nem correção automática
} as const;

/** Campos que abrem o teclado já nos números. */
const NUMERIC_KINDS = new Set<FormFieldSpec['kind']>(['phone', 'money']);

export interface FormFieldSpec {
  key: string;
  /** Em português: o campo traduz na tela. */
  label: string;
  placeholder: string;
  kind?: keyof typeof INPUT_TYPE;
  /** Como o valor aparece no visor (ex.: dígitos do preço → "R$ 189,90"). */
  format?: (value: string) => string;
}

/** Preço: guarda só os dígitos, sem zeros à esquerda (até 13). */
const onlyDigits = (v: string) => v.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13);

export function useKeyboardForm(fields: FormFieldSpec[], initial: Record<string, string> = {}) {
  const [values, setValues] = useState<Record<string, string>>(() => ({ ...initial }));
  const [active, setActive] = useState<string>(fields[0]?.key ?? '');
  /** Onde está o cursor em cada campo (sem valor = no fim, como nos formulários). */
  const [carets, setCarets] = useState<Record<string, number | undefined>>({});
  const caretsRef = useRef(carets);
  caretsRef.current = carets;

  // Os toques do teclado chegam fora do ciclo do React: estado atual em refs
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const activeRef = useRef(active);
  activeRef.current = active;
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;
  /** O teclado de letras ouve quando o cursor muda por fora (toque, colar, espaço arrastado). */
  const selectionListeners = useRef(new Set<() => void>());
  const notifySelection = useCallback(() => selectionListeners.current.forEach(cb => cb()), []);

  /** Posição do cursor no campo ativo (no fim quando a pessoa não moveu). */
  const caretOf = useCallback((key: string) => {
    const value = valuesRef.current[key] ?? '';
    const at = caretsRef.current[key];
    return at === undefined ? value.length : Math.min(Math.max(at, 0), value.length);
  }, []);

  const setCaretAt = useCallback((key: string, at: number | undefined) => {
    const next = { ...caretsRef.current, [key]: at };
    caretsRef.current = next;
    setCarets(next);
  }, []);

  /**
   * Edita o texto antes do cursor: `fn` recebe o que vem antes e devolve o novo
   * começo; o que vem depois do cursor fica como está. No fim, continua no fim.
   */
  const update = useCallback(
    (fn: (before: string) => string) => {
      const key = activeRef.current;
      const kind = fieldsRef.current.find(f => f.key === key)?.kind;
      const money = kind === 'money';
      const value = valuesRef.current[key] ?? '';
      const at = caretOf(key);
      const atEnd = caretsRef.current[key] === undefined || at >= value.length;
      let before = fn(value.slice(0, at));
      let after = value.slice(at);
      // Telefone: só números (e o "+" do DDI no começo); o resto nem entra no campo
      if (kind === 'phone') {
        before = phoneInputDigits(before);
        after = phoneInputDigits(after, false).slice(0, Math.max(0, 15 - before.replace('+', '').length));
      }
      // Preço: o valor é montado como em maquininha, o cursor fica sempre no fim
      const nextValue = money ? onlyDigits(before + after) : before + after;
      const next = { ...valuesRef.current, [key]: nextValue };
      valuesRef.current = next;
      setValues(next);
      if (!money && !atEnd) setCaretAt(key, before.length);
    },
    [caretOf, setCaretAt],
  );

  const sink = useMemo<TextSink>(
    () => ({
      insertText: async text => {
        update(v => v + text);
        return true;
      },
      deleteBackward: async () => {
        const had = caretOf(activeRef.current) > 0;
        update(v => Array.from(v).slice(0, -1).join(''));
        return had;
      },
      replaceTextBeforeCursor: async (count, text) => {
        update(v => v.slice(0, Math.max(0, v.length - count)) + text);
        return true;
      },
      // ↵: no texto longo (descrição, mensagem) pula linha; nos outros, vai ao próximo campo
      sendEnter: async () => {
        const list = fieldsRef.current;
        const i = list.findIndex(f => f.key === activeRef.current);
        if (list[i]?.kind === 'multiline') {
          update(v => v + '\n');
          return true;
        }
        if (i >= 0 && i < list.length - 1) setActive(list[i + 1].key);
        return true;
      },
      getInputContext: async (): Promise<InputContext> => {
        const field = fieldsRef.current.find(f => f.key === activeRef.current);
        const key = activeRef.current;
        const value = valuesRef.current[key] ?? '';
        const at = caretOf(key);
        return {
          before: value.slice(0, at),
          // Cursor no meio de uma palavra: a correção troca a palavra inteira
          after: value.slice(at, at + 60),
          inputType: INPUT_TYPE[field?.kind ?? 'text'],
        };
      },
      // Espaço arrastado: o cursor anda pelas letras (emoji conta como uma)
      moveCursor: async (offset: number) => {
        const key = activeRef.current;
        if (fieldsRef.current.find(f => f.key === key)?.kind === 'money') return false;
        const value = valuesRef.current[key] ?? '';
        const chars = Array.from(value);
        const current = Array.from(value.slice(0, caretOf(key))).length;
        const target = Math.min(Math.max(current + Math.round(offset), 0), chars.length);
        const at = chars.slice(0, target).join('').length;
        setCaretAt(key, at >= value.length ? undefined : at);
        notifySelection();
        return true;
      },
      onSelectionChange: (cb: () => void) => {
        selectionListeners.current.add(cb);
        return () => {
          selectionListeners.current.delete(cb);
        };
      },
    }),
    [update, caretOf, setCaretAt, notifySelection],
  );

  const setValue = useCallback(
    (key: string, value: string) => {
      const next = { ...valuesRef.current, [key]: value };
      valuesRef.current = next;
      setValues(next);
      // Valor trocado por fora (limpar, sugestão do app): o cursor volta ao fim
      setCaretAt(key, undefined);
    },
    [setCaretAt],
  );

  /** Move o cursor do campo ativo (a busca deixa tocar na letra e usar ‹ ›). */
  const moveCaret = useCallback(
    (at: number) => {
      const key = activeRef.current;
      const value = valuesRef.current[key] ?? '';
      const clamped = Math.min(Math.max(at, 0), value.length);
      setCaretAt(key, clamped >= value.length ? undefined : clamped);
      notifySelection();
    },
    [setCaretAt, notifySelection],
  );

  /** Passa a escrever no campo "key" (e o teclado relê o texto dele). */
  const focus = useCallback((key: string) => {
    activeRef.current = key;
    setActive(key);
  }, []);

  /**
   * O que cada visor precisa para ser um campo de verdade: onde está o cursor,
   * tocar entre as letras (o cursor vai para lá) e colar o que foi copiado.
   */
  const caretProps = useCallback(
    (key: string) => ({
      caret: activeRef.current === key ? caretOf(key) : undefined,
      onCaret: (at: number) => {
        const changed = activeRef.current !== key;
        focus(key);
        const value = valuesRef.current[key] ?? '';
        const clamped = Math.min(Math.max(at, 0), value.length);
        setCaretAt(key, clamped >= value.length ? undefined : clamped);
        if (!changed) notifySelection();
      },
      onPaste: (text: string) => {
        if (!text) return;
        focus(key);
        update(v => v + text);
        notifySelection();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [caretOf, setCaretAt, notifySelection, focus, update, carets, active],
  );

  const caret = caretOf(active);
  return { values, setValue, active, setActive, sink, caret, moveCaret, caretProps };
}

interface FieldProps {
  spec: FormFieldSpec;
  value: string;
  active: boolean;
  onPress: () => void;
  /** Onde está o cursor (posição no texto; só no campo ativo). Sem valor = no fim. */
  caret?: number;
  /** Tocou entre as letras: o cursor vai para `at` (posição no texto). */
  onCaret?: (at: number) => void;
  /** Segurou o campo e tocou em "Colar": o texto copiado entra no cursor. */
  onPaste?: (text: string) => void;
}

/**
 * Visor de um campo: tocar escolhe o campo; tocar numa letra põe o cursor depois
 * dela; segurar mostra "Colar" (o que foi copiado no celular entra no cursor).
 */
export function KeyboardFormField({ spec, value, active, onPress, caret, onCaret, onPaste }: FieldProps) {
  const styles = useStyles();
  const long = spec.kind === 'multiline';
  const formatted = !!(value && spec.format);
  const shown = formatted ? spec.format!(value) : value;
  // Valor formatado (preço, telefone com máscara): o cursor fica sempre no fim
  const editable = !!onCaret && !formatted;
  const chars = Array.from(shown);
  const caretChar = active ? (editable && caret !== undefined ? Array.from(value.slice(0, caret)).length : chars.length) : -1;

  // Texto longo: mostra um trecho em volta do cursor (como o campo rola no celular)
  const limit = long ? 150 : 60;
  let start = 0;
  let end = chars.length;
  if (chars.length > limit) {
    const anchor = active ? caretChar : chars.length;
    start = Math.max(0, Math.min(anchor - Math.round(limit * 0.7), chars.length - limit));
    end = Math.min(chars.length, start + limit);
  }

  // As letras só mudam quando o texto muda: o cursor piscando não refaz uma por uma
  // (eram até 150 a cada meio segundo; travava em celular fraco)
  const onCaretRef = useRef(onCaret);
  onCaretRef.current = onCaret;
  const nodes = useMemo(
    () =>
      chars.slice(start, end).map((c, j) => {
        const i = start + j;
        return editable ? (
          // Toque na letra: o cursor vai para depois dela
          <Text key={i} onPress={() => onCaretRef.current?.(chars.slice(0, i + 1).join('').length)} suppressHighlighting>
            {c}
          </Text>
        ) : (
          c
        );
      }),
    // chars vem de `shown`
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown, start, end, editable],
  );

  // Cursor piscando no campo ativo (parado em celular fraco ou em economia de bateria)
  const [blink, setBlink] = useState(true);
  useEffect(() => {
    if (!active) return;
    setBlink(true);
    if (isLiteMode()) return;
    const timer = setInterval(() => setBlink(b => !b), 530);
    return () => clearInterval(timer);
  }, [active, caret]);

  // Segurou o campo: "Colar" aparece por alguns segundos
  const [pasteOpen, setPasteOpen] = useState(false);
  useEffect(() => {
    if (!pasteOpen) return;
    const timer = setTimeout(() => setPasteOpen(false), 5000);
    return () => clearTimeout(timer);
  }, [pasteOpen]);
  const paste = async () => {
    setPasteOpen(false);
    const clip = await KeyboardBridge.getClipboard().catch(() => null);
    const text = clip && clip.kind === 'text' ? clip.text ?? '' : '';
    if (text) onPaste?.(text);
  };

  const toChar = (i: number) => onCaret?.(chars.slice(0, i).join('').length);
  const caretMark = <Text style={[styles.caretText, !blink && styles.caretHidden]}>|</Text>;

  return (
    <Pressable
      testID={`kbfield-${spec.key}`}
      accessibilityRole="button"
      accessibilityLabel={t(spec.label)}
      onPress={() => (editable ? toChar(chars.length) : onPress())}
      onLongPress={onPaste && KeyboardBridge.canUseClipboard ? () => {
        KeyboardBridge.hapticLongPress();
        if (!active) onPress();
        setPasteOpen(true);
      } : undefined}
      style={[styles.field, active && styles.fieldActive]}>
      <View style={styles.labelRow}>
        <Text style={[styles.label, active && styles.labelActive]}>{t(spec.label)}</Text>
        {pasteOpen ? (
          <Pressable testID={`kbfield-paste-${spec.key}`} accessibilityRole="button" hitSlop={8} style={styles.pasteBtn} onPress={paste}>
            <Text style={styles.pasteText}>{t('Colar')}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.valueRow}>
        {shown ? (
          <Text style={styles.value} numberOfLines={long ? 4 : 2} suppressHighlighting>
            {start > 0 ? '…' : ''}
            {caretChar >= start && caretChar - start <= nodes.length ? (
              <>
                {nodes.slice(0, caretChar - start)}
                {caretMark}
                {nodes.slice(caretChar - start)}
              </>
            ) : (
              nodes
            )}
            {end < chars.length ? '…' : ''}
          </Text>
        ) : active ? (
          caretMark
        ) : (
          <Text style={[styles.value, styles.placeholder]} numberOfLines={long ? 4 : 2}>
            {t(spec.placeholder)}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** Teclado de letras ligado ao campo ativo do formulário (sem sink = digita direto no app em foco). */
export function KeyboardFormKeys({ sink, activeKey, spec }: { sink?: TextSink; activeKey: string; spec?: FormFieldSpec }) {
  const styles = useStyles();
  return (
    <View style={styles.keys}>
      {/* Recria ao trocar de campo: maiúscula automática, sugestões e números do campo novo */}
      <TypingKeyboard key={activeKey} sink={sink} initialMode={NUMERIC_KINDS.has(spec?.kind) ? 'numeric' : 'alpha'} />
    </View>
  );
}

/** Linha de opções (etapa do funil, tipo do compromisso, horário...). */
export function ChoiceRow<T extends string>({
  options,
  value,
  onChange,
  label,
  onCard,
}: {
  options: Array<{ value: T; label: string }>;
  value: T | undefined;
  onChange: (v: T) => void;
  label?: (o: { value: T; label: string }) => string;
  /** Dentro de um card (fundo surface): opções num tom mais claro. */
  onCard?: boolean;
}) {
  const styles = useStyles();
  return (
    <View style={styles.choices}>
      {options.map(o => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            style={[styles.choice, onCard && styles.choiceOnCard, selected && styles.choiceSelected]}
            onPress={() => onChange(o.value)}>
            <Text style={[styles.choiceText, selected && styles.choiceTextSelected]} numberOfLines={1}>
              {label ? label(o) : o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  field: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: 'transparent',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 54,
  },
  fieldActive: { borderColor: colors.primary },
  label: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  labelActive: { color: colors.primaryText },
  valueRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2, minHeight: 22 },
  value: { fontSize: 15, color: colors.text, flexShrink: 1 },
  placeholder: { color: colors.textMuted },
  caretText: { color: colors.primary, fontWeight: '300', fontSize: 16 },
  caretHidden: { color: 'transparent' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  pasteBtn: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: colors.primarySoft },
  pasteText: { fontSize: 12, fontWeight: '700', color: colors.primaryText },
  // Mesma altura de teclas do teclado de letras (sugestões + 4 linhas de ~48 dp)
  keys: { height: 266 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  choice: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  choiceOnCard: { backgroundColor: colors.surfaceAlt },
  choiceSelected: { backgroundColor: colors.primarySoft },
  choiceText: { fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  choiceTextSelected: { color: colors.primaryText, fontWeight: '600' },
}));
