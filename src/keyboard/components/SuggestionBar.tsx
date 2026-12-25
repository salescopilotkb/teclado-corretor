import React, { forwardRef, memo, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Platform, Pressable, processColor, Text, View } from 'react-native';
import { KeyboardBridge } from '../../native/KeyboardBridge';
import type { ClipInfo } from '../../native/KeyboardBridge';
import { t } from '../../i18n';
import { Image } from 'react-native';
import { Icon } from './Icon';
import { makeStyles, useColors } from '../theme';
import { useCompactKeyboard } from '../hooks/useCompactKeyboard';
import { MenuToggle, useMenuToggle } from './MenuToggle';

/**
 * Barra de sugestões acima das teclas (como no iPhone e no Gboard):
 * a palavra digitada "entre aspas" quando ela não existe no dicionário,
 * a melhor sugestão em destaque e mais uma ou duas opções.
 *
 * O estado mora aqui dentro: a cada letra só esta barra se redesenha,
 * não o teclado inteiro.
 */

export interface SuggestionItem {
  text: string;
  /** true = manter o que foi digitado (só adiciona o espaço). */
  literal: boolean;
  /** A digitada está certa (dicionário ou palavra aprendida): aparece sem aspas. */
  correct?: boolean;
  /** A que fica em destaque (a que entra com o espaço). */
  best?: boolean;
  /** A assinatura da pessoa (Configurações do teclado): entra como está, com um toque. */
  signature?: boolean;
  /** Um e-mail que a pessoa já digitou: completa o que ela começou a escrever. */
  email?: boolean;
  /**
   * A palavra que a pessoa tinha digitado antes da correção automática (aparece depois
   * de ⌫ apagar o espaço): tocar volta a ela e a guarda no dicionário.
   */
  revert?: boolean;
}

export interface SuggestionBarHandle {
  show(items: SuggestionItem[]): void;
}

interface Props {
  onPick: (item: SuggestionItem) => void;
  /**
   * Cópia recente para colar: enquanto existe, a faixa mostra SÓ ela (o corretor
   * volta assim que a pessoa digita, cola ou dispensa). As duas nunca se misturam.
   */
  clip?: ClipInfo | null;
  onPasteClip?: () => void;
  onDismissClip?: () => void;
  /** Teclado digitando no app (não num formulário do KEYCON): mostra ali o preenchimento automático. */
  autofill?: boolean;
}

/** As duas listas mostram o mesmo (texto e jeito de cada casa)? */
function sameItems(a: SuggestionItem[], b: SuggestionItem[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (
      x.text !== y.text || x.literal !== y.literal || !!x.correct !== !!y.correct || !!x.best !== !!y.best ||
      !!x.signature !== !!y.signature || !!x.email !== !!y.email || !!x.revert !== !!y.revert
    ) {
      return false;
    }
  }
  return true;
}

/** Na web o Pressable espera 50 ms antes do toque; aqui não precisa. */
const WEB_NO_PRESS_DELAY = Platform.OS === 'web' ? ({ delayPressIn: 0 } as object) : {};

export const SuggestionBar = memo(
  forwardRef<SuggestionBarHandle, Props>(({ onPick, autofill = false, clip, onPasteClip, onDismissClip }, ref) => {
    const colors = useColors();
    const styles = useStyles();
    const compact = useCompactKeyboard();
    const [items, setItems] = useState<SuggestionItem[]>([]);
    // Setinha do menu, na ponta direita (deitado o menu não recolhe: não aparece)
    const menuToggle = useMenuToggle();
    const toggle =
      menuToggle && !compact ? (
        <View style={styles.toggle}>
          <MenuToggle hidden={menuToggle.hidden} onPress={menuToggle.toggle} />
        </View>
      ) : null;

    // Mesmas sugestões de antes (a barra é pedida a cada tecla): não redesenha
    useImperativeHandle(ref, () => ({ show: next => setItems(prev => (sameItems(prev, next) ? prev : next)) }), []);

    // Preenchimento automático do Android (e-mails, endereços): as sugestões aparecem
    // por cima desta faixa, como no Gboard, e não numa caixinha sobre a tela
    const barRef = useRef<View>(null);
    const reportArea = useCallback(() => {
      if (!autofill) return;
      const color = processColor(colors.bg);
      barRef.current?.measure((_x, _y, width, height, pageX, pageY) => {
        KeyboardBridge.setAutofillArea({ x: pageX, y: pageY, width, height, color: typeof color === 'number' ? color : 0 });
      });
    }, [autofill, colors.bg]);
    useEffect(() => {
      reportArea();
    }, [reportArea]);
    useEffect(() => {
      if (!autofill) return;
      return () => KeyboardBridge.setAutofillArea(null);
    }, [autofill]);

    // Em destaque: a marcada (a que entra com o espaço) ou a primeira sugestão de verdade
    const marked = items.findIndex(i => i.best);
    const highlighted = marked >= 0 ? marked : items.findIndex(i => !i.literal && !i.signature && !i.email);

    if (clip) {
      const label = clip.sensitive ? '••••••' : clip.kind === 'image' ? t('Imagem copiada') : (clip.text ?? '').replace(/\s+/g, ' ');
      return (
        <View ref={barRef} style={[styles.bar, compact && styles.barCompact]} testID="suggestion-bar" onLayout={reportArea}>
          <Pressable
            {...WEB_NO_PRESS_DELAY}
            testID="clipboard-paste"
            accessibilityRole="button"
            accessibilityLabel={t('Colar: {text}', { text: clip.sensitive ? t('conteúdo copiado') : label })}
            onPress={onPasteClip}
            android_ripple={{ color: colors.surfaceActive }}
            style={({ pressed }) => [styles.clip, compact && styles.cellCompact, pressed && styles.cellPressed]}>
            <Icon name="notas" size={16} color={colors.primaryText} />
            {clip.kind === 'image' && clip.preview && !clip.sensitive ? <Image resizeMethod="resize" source={{ uri: clip.preview }} style={styles.clipThumb} /> : null}
            <Text numberOfLines={1} style={styles.clipText}>
              {label}
            </Text>
            <Text style={styles.clipAction}>{t('Colar')}</Text>
          </Pressable>
          <Pressable
            {...WEB_NO_PRESS_DELAY}
            testID="clipboard-dismiss"
            accessibilityRole="button"
            accessibilityLabel={t('Dispensar')}
            hitSlop={8}
            onPress={onDismissClip}
            style={({ pressed }) => [styles.clipClose, pressed && styles.cellPressed]}>
            <Icon name="fechar" size={16} color={colors.textMuted} />
          </Pressable>
          {toggle}
        </View>
      );
    }

    return (
      <View ref={barRef} style={[styles.bar, compact && styles.barCompact]} testID="suggestion-bar" onLayout={reportArea}>
        {items.map((item, i) => (
          // Chave pelo lugar: a cada letra só o texto muda. Com o texto na chave, as três casas
          // eram apagadas e criadas de novo a cada tecla (pesava no iPhone)
          <React.Fragment key={i}>
            {i > 0 && <View style={styles.divider} />}
            <Pressable
              {...WEB_NO_PRESS_DELAY}
              testID={item.signature ? 'suggestion-signature' : `suggestion-${i}`}
              accessibilityRole="button"
              accessibilityLabel={
                item.signature
                  ? t('Inserir assinatura: {text}', { text: item.text })
                  : item.email
                    ? t('Inserir e-mail: {text}', { text: item.text })
                    : undefined
              }
              onPress={() => onPick(item)}
              android_ripple={{ color: colors.surfaceActive }}
              style={({ pressed }) => [
                styles.cell,
                compact && styles.cellCompact,
                (item.signature || item.email) && styles.signature,
                pressed && styles.cellPressed,
              ]}>
              {item.signature ? <Icon name="editar" size={14} color={colors.primaryText} /> : null}
              <Text
                numberOfLines={1}
                style={[
                  styles.text,
                  i === highlighted && styles.textBest,
                  item.literal && !item.correct && styles.textLiteral,
                  (item.signature || item.email) && styles.signatureText,
                ]}>
                {item.literal && !item.correct ? `“${item.text}”` : item.signature ? item.text.replace(/\s+/g, ' ') : item.text}
              </Text>
            </Pressable>
          </React.Fragment>
        ))}
        {/* Sem sugestões: a setinha continua na ponta direita */}
        {toggle && items.length === 0 && <View style={styles.cell} />}
        {toggle}
      </View>
    );
  }),
);

/** Mais baixa no iPhone: o teclado fica com a altura do teclado da Apple (menuTopAdjust). */
const IPHONE = Platform.OS === 'ios' && !Platform.isPad;

const useStyles = makeStyles(colors => ({
  bar: {
    height: IPHONE ? 36 : 40,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
    backgroundColor: colors.bg,
  },
  toggle: { paddingLeft: 6, paddingRight: 4, justifyContent: 'center' },
  cell: {
    flex: 1,
    height: IPHONE ? 32 : 36,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  cellPressed: {
    backgroundColor: colors.surfaceActive,
  },
  /** Celular deitado: faixa mais baixa (sobra altura para as teclas). */
  barCompact: { height: 34 },
  cellCompact: { height: 30 },
  signature: {
    flexDirection: 'row',
    gap: 6,
    marginRight: 4,
    backgroundColor: colors.primarySoft,
    borderRadius: 18,
  },
  signatureText: {
    flexShrink: 1,
    fontSize: 14,
    color: colors.primaryText,
  },
  divider: {
    width: 1,
    height: 20,
    backgroundColor: colors.scheme === 'dark' ? 'rgba(255, 255, 255, 0.2)' : 'rgba(27, 30, 38, 0.18)',
  },
  text: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '400',
  },
  textBest: {
    color: colors.text,
    fontWeight: '600',
  },
  textLiteral: {
    color: colors.textMuted,
  },
  clip: {
    flex: 1,
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    marginLeft: 4,
    borderRadius: 17,
    backgroundColor: colors.primarySoft,
  },
  clipThumb: { width: 26, height: 26, borderRadius: 5 },
  clipText: { flex: 1, color: colors.text, fontSize: 14 },
  clipAction: { color: colors.primaryText, fontSize: 13, fontWeight: '600' },
  clipClose: { width: 36, height: 34, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
}));
