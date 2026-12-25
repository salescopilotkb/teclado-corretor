/**
 * Formulário dentro do teclado (cadastro de cliente, compromisso...).
 *
 * O teclado do sistema não pode ter TextInput: ele pegaria o foco e o campo
 * da conversa (WhatsApp) perderia o teclado. Então cada campo aqui é só um
 * "visor", e o teclado de letras do KEYCON escreve nele (TextSink).
 *
 * Como num campo de verdade: tocar entre as letras escolhe onde escrever, arrastar
 * o espaço anda com o cursor, tocar de novo no campo mostra "Colar", e no texto longo
 * (descrição, mensagem) o ↵ pula linha.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { InputContext } from '../../native/KeyboardBridge';
import { isLiteMode } from '../utils/idle';
import { t } from '../../i18n';
import { glassBorder, makeStyles, radius, spacing, useColors } from '../theme';
import { TypingKeyboard } from './TypingKeyboard';
import type { TextSink } from './TypingKeyboard';

import { NO_AUTO_CAPS } from '../typing/typingContext';
import { phoneInputDigits } from '../../crm/crm';
import { caretAfterLines } from '../typing/cursorLines';
import { FieldText } from './FieldText';
import type { TextRange } from './FieldText';
import { claimFieldPopup, closeFieldPopup, releaseFieldPopup } from './fieldPopup';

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

/** Todos os campos crescem até 5 linhas conforme a pessoa escreve; depois rolam por dentro. */
const MAX_LINES = 5;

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
  /** Começo de cada linha como aparece em cada campo (o cursor sobe e desce por elas). */
  const lineStarts = useRef<Record<string, number[] | undefined>>({});

  /** Posição do cursor no campo ativo (no fim quando a pessoa não moveu). */
  const caretOf = useCallback((key: string) => {
    const value = valuesRef.current[key] ?? '';
    const at = caretsRef.current[key];
    return at === undefined ? value.length : Math.min(Math.max(at, 0), value.length);
  }, []);

  /** Trecho selecionado em cada campo (2+ toques seguidos, "Selecionar tudo"). */
  const [selections, setSelections] = useState<Record<string, TextRange | undefined>>({});
  const selectionsRef = useRef(selections);
  selectionsRef.current = selections;
  const selectionOf = useCallback((key: string): TextRange | null => {
    const s = selectionsRef.current[key];
    const len = (valuesRef.current[key] ?? '').length;
    if (!s) return null;
    const start = Math.max(0, Math.min(s.start, len));
    const end = Math.max(start, Math.min(s.end, len));
    return end > start ? { start, end } : null;
  }, []);
  const setSelection = useCallback((key: string, range: TextRange | null) => {
    const next = { ...selectionsRef.current, [key]: range ?? undefined };
    selectionsRef.current = next;
    setSelections(next);
  }, []);

  const setCaretAt = useCallback(
    (key: string, at: number | undefined) => {
      // Mexeu no cursor: a seleção acaba (como num campo de verdade)
      if (selectionsRef.current[key]) setSelection(key, null);
      const next = { ...caretsRef.current, [key]: at };
      caretsRef.current = next;
      setCarets(next);
    },
    [setSelection],
  );

  /** Tira o trecho selecionado do texto; o cursor fica onde ele começava. true = tinha seleção. */
  const dropSelection = useCallback(
    (key: string): boolean => {
      const sel = selectionOf(key);
      if (!sel) return false;
      const value = valuesRef.current[key] ?? '';
      const next = { ...valuesRef.current, [key]: value.slice(0, sel.start) + value.slice(sel.end) };
      valuesRef.current = next;
      setValues(next);
      setSelection(key, null);
      const len = next[key].length;
      const caretNext = { ...caretsRef.current, [key]: sel.start >= len ? undefined : sel.start };
      caretsRef.current = caretNext;
      setCarets(caretNext);
      return true;
    },
    [selectionOf, setSelection],
  );

  /**
   * Edita o texto antes do cursor: `fn` recebe o que vem antes e devolve o novo
   * começo; o que vem depois do cursor fica como está. No fim, continua no fim.
   */
  const update = useCallback(
    (fn: (before: string) => string) => {
      const key = activeRef.current;
      // Começou a digitar: o popup "Colar" some
      closeFieldPopup();
      // Com um trecho selecionado, o que for digitado entra no lugar dele
      dropSelection(key);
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
    [caretOf, setCaretAt, dropSelection],
  );

  const sink = useMemo<TextSink>(
    () => ({
      insertText: async text => {
        update(v => v + text);
        return true;
      },
      deleteBackward: async () => {
        if (dropSelection(activeRef.current)) {
          notifySelection();
          return true;
        }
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
      // Espaço arrastado para cima/baixo: linha a linha (campos de várias linhas)
      moveCursorLines: async (lines: number) => {
        const key = activeRef.current;
        if (fieldsRef.current.find(f => f.key === key)?.kind === 'money') return false;
        const value = valuesRef.current[key] ?? '';
        const at = caretAfterLines(value, caretOf(key), lines, lineStarts.current[key]);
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
    [update, caretOf, setCaretAt, notifySelection, dropSelection],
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
      selection: activeRef.current === key ? selectionOf(key) : null,
      /** 2+ toques seguidos (palavra, frase, tudo) ou "Selecionar tudo". */
      onSelect: (range: TextRange) => {
        focus(key);
        const len = (valuesRef.current[key] ?? '').length;
        const start = Math.max(0, Math.min(range.start, len));
        const end = Math.max(start, Math.min(range.end, len));
        const caretNext = { ...caretsRef.current, [key]: end >= len ? undefined : end };
        caretsRef.current = caretNext;
        setCarets(caretNext);
        setSelection(key, end > start ? { start, end } : null);
        notifySelection();
      },
      onCaret: (at: number) => {
        const changed = activeRef.current !== key;
        focus(key);
        const value = valuesRef.current[key] ?? '';
        const clamped = Math.min(Math.max(at, 0), value.length);
        setCaretAt(key, clamped >= value.length ? undefined : clamped);
        if (!changed) notifySelection();
      },
      onLines: (starts: number[]) => {
        lineStarts.current[key] = starts;
      },
      onPaste: (text: string) => {
        if (!text) return;
        focus(key);
        update(v => v + text);
        notifySelection();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [caretOf, selectionOf, setSelection, setCaretAt, notifySelection, focus, update, carets, selections, active],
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
  /** "Colar" no popup: o texto copiado entra no cursor (ou no lugar da seleção). */
  onPaste?: (text: string) => void;
  /** Trecho selecionado (só no campo ativo). */
  selection?: TextRange | null;
  /** Selecionou um trecho (toques seguidos ou "Selecionar tudo"). */
  onSelect?: (range: TextRange) => void;
  /** Começo de cada linha como aparece no campo (cursor para cima e para baixo). */
  onLines?: (starts: number[]) => void;
}

/**
 * Visor de um campo: o 1º toque escolhe o campo e põe o cursor onde o dedo tocou; o
 * 2º toque (campo já escolhido) mostra "Colar" (o que foi copiado no celular entra no
 * cursor). Cresce até 5 linhas e depois rola por dentro.
 */
export function KeyboardFormField({ spec, value, active, onPress, caret, onCaret, onPaste, selection, onSelect, onLines }: FieldProps) {
  const styles = useStyles();
  const formatted = !!(value && spec.format);
  const shown = formatted ? spec.format!(value) : value;
  // Valor formatado (preço, telefone com máscara): o cursor fica sempre no fim
  const editable = !!onCaret && !formatted;
  // Cursor (índice no texto mostrado): no valor formatado (preço, telefone) fica no fim
  const caretAt = active ? (editable && caret !== undefined ? caret : shown.length) : undefined;
  const colors = useColors();

  // Cursor piscando no campo ativo (parado em celular fraco ou em economia de bateria)
  const [blink, setBlink] = useState(true);
  useEffect(() => {
    if (!active) return;
    setBlink(true);
    if (isLiteMode()) return;
    const timer = setInterval(() => setBlink(b => !b), 530);
    return () => clearInterval(timer);
  }, [active, caret]);

  // Popup pequeno no canto de cima da caixa: "Colar" (há texto copiado) e "Selecionar
  // tudo" (há um trecho selecionado). Aparece no 2º toque no campo e some quando a pessoa
  // toca em qualquer outro lugar ou começa a digitar (fieldPopup)
  const [popup, setPopupState] = useState<{ paste: boolean; selectAll: boolean } | null>(null);
  const close = useRef(() => setPopupState(null)).current;
  const setPopup = (next: { paste: boolean; selectAll: boolean } | null) => {
    if (next) claimFieldPopup(close);
    else releaseFieldPopup(close);
    setPopupState(next);
  };
  useEffect(() => () => releaseFieldPopup(close), [close]);
  // Já houve um toque neste campo desde que ele virou o ativo (o próximo mostra "Colar")
  const touched = useRef(false);
  // O campo deixou de ser o ativo (foi para outra caixa): o popup some e a contagem zera
  useEffect(() => {
    if (active) return;
    touched.current = false;
    setPopup(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
  /** Há texto copiado? (Android: a cópia que o teclado acompanha; sem custo de tempo) */
  const offerPaste = (withSelectAll = false) => {
    if (!onPaste || !KeyboardBridge.canUseClipboard) {
      if (withSelectAll) setPopup({ paste: false, selectAll: true });
      return;
    }
    KeyboardBridge.getClipboard()
      .then(clip => {
        const has = !!(clip && clip.kind === 'text' && !clip.sensitive && clip.text);
        if (has || withSelectAll) setPopup({ paste: has, selectAll: withSelectAll });
        else setPopup(null);
      })
      .catch(() => (withSelectAll ? setPopup({ paste: false, selectAll: true }) : setPopup(null)));
  };
  const paste = async () => {
    setPopup(null);
    const clip = await KeyboardBridge.getClipboard().catch(() => null);
    const text = clip && clip.kind === 'text' ? clip.text ?? '' : '';
    if (text) onPaste?.(text);
  };
  // 1º toque: só escolhe o campo e põe o cursor; com o campo já escolhido, "Colar"
  const tapAt = (at: number) => {
    const second = active && touched.current;
    touched.current = true;
    onCaret?.(at);
    if (second) offerPaste();
  };
  const select = (range: TextRange) => {
    onSelect?.(range);
    offerPaste(true);
  };

  return (
    <Pressable
      testID={`kbfield-${spec.key}`}
      accessibilityRole="button"
      accessibilityLabel={t(spec.label)}
      // Toque fora das letras: o cursor vai para o fim (como num campo de texto)
      onPress={() => {
        if (editable) return tapAt(shown.length);
        const second = active && touched.current;
        touched.current = true;
        onPress();
        if (second) offerPaste();
      }}
      style={[styles.field, active && styles.fieldActive]}>
      {popup ? (
        <View style={styles.popup} testID={`kbfield-popup-${spec.key}`}>
          {popup.paste ? (
            // onPressIn: age no começo do toque (qualquer toque fecha o popup logo em seguida)
            <Pressable testID={`kbfield-paste-${spec.key}`} accessibilityRole="button" hitSlop={6} style={styles.popupItem} onPressIn={paste}>
              <Text style={styles.popupText}>{t('Colar')}</Text>
            </Pressable>
          ) : null}
          {popup.paste && popup.selectAll ? <View style={styles.popupSep} /> : null}
          {popup.selectAll ? (
            <Pressable
              testID={`kbfield-select-all-${spec.key}`}
              accessibilityRole="button"
              hitSlop={6}
              style={styles.popupItem}
              onPressIn={() => {
                setPopup(null);
                onSelect?.({ start: 0, end: shown.length });
              }}>
              <Text style={styles.popupText}>{t('Selecionar tudo')}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <View style={styles.labelRow}>
        <Text style={[styles.label, active && styles.labelActive]}>{t(spec.label)}</Text>
      </View>
      <View style={styles.valueRow}>
        {shown || active ? (
          // O texto inteiro, como num campo de verdade: o cursor não ocupa espaço e o
          // campo rola (com o dedo ou seguindo o cursor) quando passa da altura
          <View style={styles.flex}>
            <FieldText
              testID={`kbfield-text-${spec.key}`}
              text={shown}
              caret={caretAt}
              blink={blink}
              selection={active ? selection : null}
              onCaretAt={editable ? tapAt : undefined}
              onSelect={editable && onSelect ? select : undefined}
              onLines={onLines}
              selectionColor={colors.primarySoft}
              maxLines={MAX_LINES}
              lineHeight={20}
              textStyle={styles.value}
              caretColor={colors.primary}
            />
          </View>
        ) : (
          <Text style={[styles.value, styles.placeholder]} numberOfLines={MAX_LINES}>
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
            style={[styles.choice, onCard && styles.choiceOnCard, selected && styles.choiceSelected, onCard && selected && styles.choiceOnCardSelected]}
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
  flex: { flex: 1 },
  value: { fontSize: 15, lineHeight: 20, color: colors.text, flexShrink: 1 },
  placeholder: { color: colors.textMuted },
  caretText: { color: colors.primary, fontWeight: '300', fontSize: 16 },
  caretHidden: { color: 'transparent' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  // Popup pequeno no canto de cima da caixa, dentro dela: nunca fica escondido atrás
  // da barra de cima (campos colados no topo) nem cobre o nome do campo
  popup: {
    position: 'absolute',
    top: 3,
    right: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.text,
    paddingHorizontal: 4,
    elevation: 12,
    zIndex: 20,
  },
  popupItem: { paddingHorizontal: spacing.md, paddingVertical: 5 },
  popupText: { fontSize: 13, fontWeight: '600', color: colors.canvas },
  popupSep: { width: StyleSheet.hairlineWidth, alignSelf: 'stretch', marginVertical: 6, backgroundColor: colors.canvas, opacity: 0.4 },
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
  // No app: vidro com a borda fina (coral no escolhido), como os outros botões
  choiceOnCard: { backgroundColor: colors.surfaceAlt, ...glassBorder(colors) },
  choiceOnCardSelected: colors.glass ? { borderColor: colors.primary, borderTopColor: colors.primary } : {},
  choiceSelected: { backgroundColor: colors.primarySoft },
  choiceText: { fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  choiceTextSelected: { color: colors.primaryText, fontWeight: '600' },
}));
