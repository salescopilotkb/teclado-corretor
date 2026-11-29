/**
 * Conta › Configurações do teclado.
 *  - Digitação: correção automática, sugestões, maiúscula automática e ponto com
 *    dois espaços (todos ligados por padrão, como o teclado sempre foi).
 *  - Tamanho das teclas: compacto, normal (padrão), grande e muito grande. O teclado
 *    cresce junto (mais fácil para quem enxerga ou acerta menos as teclas).
 *  - Vibração e som ao tocar (desligados por padrão).
 *  - Idiomas que o botão de idioma do teclado alterna.
 *  - Ordem das abas do menu do teclado (também dá para arrastar no próprio teclado).
 *  - Prévia do que foi copiado (Android), assinatura e tom de pele dos emojis.
 *  - Meu dicionário: as palavras que a pessoa marcou como certas (ou que o teclado
 *    aprendeu de tanto ela usar) e que não estão no dicionário do idioma. Dá para
 *    tirar uma palavra marcada sem querer, acrescentar uma nova ou apagar tudo.
 * Tudo é da CONTA: fica no aparelho, separado por conta, e vai na cópia na nuvem
 * (a pessoa recebe o dicionário e os ajustes dela em outro celular).
 */
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, Switch, Text, TextInput, View } from 'react-native';
import { getTypingLanguage, LANGUAGES, t } from '../../i18n';
import type { Lang } from '../../i18n';
import { makeStyles, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { Icon } from '../../keyboard/components/Icon';
import { addWord, clearUserWords, forgetWord, learnedWords, reloadUserWords } from '../../keyboard/typing/userWords';
import { syncUserWordsOwner } from '../../keyboard/typing/userWordsStore';
import * as KS from '../../keyboard/keyboardSettings';
import type { KeySize, SkinTone, Vibration } from '../../keyboard/keyboardSettings';
import { isDictionaryWord } from '../../keyboard/typing/lexicon';
import { forgetEmail, savedEmails } from '../../keyboard/typing/emailMemory';
import { ChoiceRow } from '../../keyboard/components/KeyboardForm';
import { Repo } from '../../storage/storage';
import type { MenuTab } from '../../types';
import { Button, Card, CardText, CardTitle, Page, SubHeader } from '../components/ui';

const ALL_LANGS = LANGUAGES.map(l => l.id) as Lang[];

const BOTTOM_SPACE_LABELS: Record<KS.BottomSpace, string> = {
  less: 'Menos',
  auto: 'Automático',
  more: 'Mais',
  most: 'Bem mais',
};

/** Android 15+: o próprio teclado reserva o espaço da barra de navegação (dá para ajustar). */
const SHOW_BOTTOM_SPACE = Platform.OS === 'android' && Number(Platform.Version) >= 35;

const KEY_SIZE_LABELS: Record<KeySize, string> = {
  compact: 'Compacto',
  normal: 'Normal',
  large: 'Grande',
  xlarge: 'Muito grande',
};
const VIBRATION_LABELS: Record<Vibration, string> = {
  off: 'Desligada',
  light: 'Fraca',
  medium: 'Média',
  strong: 'Forte',
};
const MENU_LABELS: Record<MenuTab, string> = {
  files: 'Locker',
  products: 'Produtos',
  shortcuts: 'Atalhos',
  agenda: 'Agenda',
  crm: 'CRM',
  more: 'Mais',
};

/** Um liga/desliga com título e explicação. */
function SwitchRow({
  title,
  text,
  value,
  onChange,
  testID,
}: {
  title: string;
  text: string;
  value: boolean;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  const styles = useStyles();
  const colors = useColors();
  return (
    <View style={styles.switchRow}>
      <View style={styles.flex}>
        <Text style={styles.rowTitle}>{title}</Text>
        {text ? <Text style={styles.rowText}>{text}</Text> : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.primary, false: colors.surfaceActive }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
}

/** Estado ligado a uma configuração: grava na hora e redesenha. */
function useSetting<T>(read: () => T, write: (v: T) => void): [T, (v: T) => void] {
  const [value, setValue] = useState(read);
  return [
    value,
    v => {
      write(v);
      setValue(v);
    },
  ];
}

export function KeyboardSettingsScreen({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [autocorrect, setAutocorrect] = useSetting(KS.autocorrectOn, KS.setAutocorrect);
  const [suggestions, setSuggestions] = useSetting(KS.suggestionsOn, KS.setSuggestions);
  const [autoCaps, setAutoCaps] = useSetting(KS.autoCapsOn, KS.setAutoCaps);
  const [doubleSpace, setDoubleSpace] = useSetting(KS.doubleSpaceOn, KS.setDoubleSpace);
  const [keySize, setKeySize] = useSetting(KS.keySize, KS.setKeySize);
  const [bottomSpace, setBottomSpace] = useSetting(KS.bottomSpace, KS.setBottomSpace);
  const [vibration, setVibration] = useSetting(KS.vibration, KS.setVibration);
  const [sound, setSound] = useSetting(KS.soundOn, KS.setSound);
  const [langs, setLangs] = useSetting(KS.typingLanguages, KS.setTypingLanguages);
  const [menuOrder, setMenuOrder] = useSetting(Repo.getMenuOrder, Repo.setMenuOrder);
  const [clipPreview, setClipPreview] = useSetting(KS.clipPreviewOn, KS.setClipPreview);
  const [sign, setSign] = useSetting(KS.signature, KS.setSignature);
  const [tone, setTone] = useSetting(KS.skinTone, KS.setSkinTone);

  const [emails, setEmails] = useState(savedEmails);
  const [lang, setLang] = useState<Lang>(getTypingLanguage);
  const [version, setVersion] = useState(0);
  const [newWord, setNewWord] = useState('');
  // O dicionário é da conta: confere a conta e relê o que o teclado gravou
  useState(() => {
    syncUserWordsOwner();
    reloadUserWords();
    return true;
  });

  // As palavras "da pessoa": aprendidas e fora do dicionário do idioma (em ordem alfabética)
  const words = useMemo(
    () =>
      learnedWords(lang)
        .filter(w => !isDictionaryWord(lang, w.key))
        .sort((a, b) => a.form.localeCompare(b.form, lang)),
    // version: relê depois de tirar ou acrescentar
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, version],
  );

  const remove = (form: string) =>
    Alert.alert(t('Tirar do dicionário'), t('"{word}" volta a ser corrigida pelo teclado.', { word: form }), [
      { text: t('Cancelar'), style: 'cancel' },
      {
        text: t('Tirar'),
        style: 'destructive',
        onPress: () => {
          forgetWord(lang, form);
          setVersion(v => v + 1);
        },
      },
    ]);

  const add = () => {
    const word = newWord.trim();
    if (!word) return;
    if (!addWord(lang, word)) {
      Alert.alert(t('Atenção'), t('Use só letras (de 2 a 30), sem espaços nem números.'));
      return;
    }
    setNewWord('');
    setVersion(v => v + 1);
  };

  const clearLearned = () =>
    Alert.alert(
      t('Apagar o que o teclado aprendeu?'),
      t('O teclado esquece as palavras e o jeito de escrever que aprendeu com você, em todos os idiomas. Não dá para desfazer.'),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Apagar'),
          style: 'destructive',
          onPress: () => {
            clearUserWords(ALL_LANGS);
            setVersion(v => v + 1);
          },
        },
      ],
    );

  const toggleLang = (id: Lang, on: boolean) => {
    const next = on ? [...langs, id] : langs.filter(l => l !== id);
    if (!next.length) {
      Alert.alert(t('Atenção'), t('Deixe pelo menos um idioma ligado.'));
      return;
    }
    setLangs(ALL_LANGS.filter(l => next.includes(l)));
  };

  const moveTab = (index: number, delta: number) => {
    const to = index + delta;
    if (to < 0 || to >= menuOrder.length) return;
    const next = [...menuOrder];
    [next[index], next[to]] = [next[to], next[index]];
    setMenuOrder(next);
  };

  // Prévia: três teclas do tamanho escolhido
  const previewHeight = 42 + KS.keyHeightExtra(keySize);
  const previewFont = Math.round(20 * KS.keyFontScale());

  return (
    <Page>
      <SubHeader title={t('Configurações do teclado')} onBack={onBack} />

      <Card>
        <CardTitle>{t('Digitação')}</CardTitle>
        <SwitchRow
          testID="kbset-autocorrect"
          title={t('Correção automática')}
          text={t('Ao apertar espaço, o teclado troca a palavra errada pela certa. Desligada, ele só mostra as sugestões e você escolhe.')}
          value={autocorrect}
          onChange={setAutocorrect}
        />
        <SwitchRow
          testID="kbset-suggestions"
          title={t('Sugestões de palavras')}
          text={t('A barra em cima das letras, com as palavras que você provavelmente quer escrever.')}
          value={suggestions}
          onChange={setSuggestions}
        />
        <SwitchRow
          testID="kbset-autocaps"
          title={t('Maiúscula automática')}
          text={t('Começa a mensagem e cada frase com letra maiúscula.')}
          value={autoCaps}
          onChange={setAutoCaps}
        />
        <SwitchRow
          testID="kbset-doublespace"
          title={t('Ponto com dois espaços')}
          text={t('Dois toques rápidos no espaço colocam um ponto final.')}
          value={doubleSpace}
          onChange={setDoubleSpace}
        />
      </Card>

      <Card>
        <CardTitle>{t('Tamanho das teclas')}</CardTitle>
        <CardText>{t('Teclas maiores são mais fáceis de ver e de acertar. O teclado fica mais alto junto.')}</CardText>
        <ChoiceRow
          onCard
          options={KS.KEY_SIZES.map(v => ({ value: v, label: t(KEY_SIZE_LABELS[v]) }))}
          value={keySize}
          onChange={setKeySize}
        />
        <View style={styles.preview} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {['A', 'S', 'D', 'F'].map(l => (
            <View key={l} style={[styles.previewKey, { height: previewHeight }]}>
              <Text style={[styles.previewLabel, { fontSize: previewFont }]}>{l}</Text>
            </View>
          ))}
        </View>
      </Card>

      {SHOW_BOTTOM_SPACE ? (
        <Card>
          <CardTitle>{t('Espaço embaixo do teclado')}</CardTitle>
          <CardText>
            {t('O teclado deixa sozinho o espaço da barra do celular. Se a barra cobrir as últimas teclas, escolha "Mais"; se sobrar espaço, "Menos".')}
          </CardText>
          <ChoiceRow
            onCard
            options={KS.BOTTOM_SPACES.map(v => ({ value: v, label: t(BOTTOM_SPACE_LABELS[v]) }))}
            value={bottomSpace}
            onChange={setBottomSpace}
          />
        </Card>
      ) : null}

      <Card>
        <CardTitle>{t('Vibração e som ao tocar')}</CardTitle>
        <Text style={styles.label}>{t('Vibração')}</Text>
        <ChoiceRow
          onCard
          options={KS.VIBRATIONS.map(v => ({ value: v, label: t(VIBRATION_LABELS[v]) }))}
          value={vibration}
          onChange={setVibration}
        />
        <SwitchRow
          testID="kbset-sound"
          title={t('Som das teclas')}
          text={
            Platform.OS === 'ios'
              ? t('No iPhone, a vibração e o som precisam do Acesso Total ligado para o teclado.')
              : t('O som segue o volume do celular.')
          }
          value={sound}
          onChange={setSound}
        />
      </Card>

      <Card>
        <CardTitle>{t('Idiomas do teclado')}</CardTitle>
        <CardText>{t('Os idiomas que o botão de idioma do teclado alterna. Desligue os que você não usa.')}</CardText>
        {LANGUAGES.map(l => (
          <SwitchRow
            key={l.id}
            testID={`kbset-lang-${l.id}`}
            title={l.label}
            text=""
            value={langs.includes(l.id as Lang)}
            onChange={on => toggleLang(l.id as Lang, on)}
          />
        ))}
      </Card>

      <Card>
        <CardTitle>{t('Ordem das abas do menu')}</CardTitle>
        <CardText>{t('Use as setas para mudar a ordem. No teclado, também dá para segurar uma aba e arrastar.')}</CardText>
        {menuOrder.map((tab, i) => (
          <View key={tab} style={styles.orderRow}>
            <Text style={styles.orderText}>{tab === 'files' ? 'Locker' : t(MENU_LABELS[tab])}</Text>
            <Pressable
              testID={`kbset-up-${tab}`}
              accessibilityRole="button"
              accessibilityLabel={t('Subir {name}', { name: t(MENU_LABELS[tab]) })}
              disabled={i === 0}
              onPress={() => moveTab(i, -1)}
              style={[styles.orderBtn, i === 0 && styles.disabled]}>
              <Text style={styles.orderArrow}>↑</Text>
            </Pressable>
            <Pressable
              testID={`kbset-down-${tab}`}
              accessibilityRole="button"
              accessibilityLabel={t('Descer {name}', { name: t(MENU_LABELS[tab]) })}
              disabled={i === menuOrder.length - 1}
              onPress={() => moveTab(i, 1)}
              style={[styles.orderBtn, i === menuOrder.length - 1 && styles.disabled]}>
              <Text style={styles.orderArrow}>↓</Text>
            </Pressable>
          </View>
        ))}
      </Card>

      {Platform.OS === 'android' ? (
        <Card>
          <SwitchRow
            testID="kbset-clip"
            title={t('Mostrar o que foi copiado')}
            text={t('Quando você copia um texto, ele aparece na barra de sugestões para colar com um toque. Desligue se não quiser o texto copiado à mostra.')}
            value={clipPreview}
            onChange={setClipPreview}
          />
        </Card>
      ) : null}

      <Card>
        <CardTitle>{t('Assinatura')}</CardTitle>
        <CardText>
          {t('Aparece na barra de sugestões no começo de uma mensagem, de uma linha ou de uma frase. Um toque e ela entra no texto.')}
        </CardText>
        <TextInput
          testID="kbset-signature"
          style={[styles.input, styles.signatureInput]}
          value={sign}
          onChangeText={setSign}
          placeholder={t('Ex.: Rafael, KEYCON Imóveis')}
          placeholderTextColor={colors.textMuted}
          multiline
          maxLength={200}
        />
      </Card>

      <Card>
        <CardTitle>{t('Tom de pele dos emojis')}</CardTitle>
        <View style={styles.tones}>
          {KS.SKIN_TONES.map(v => (
            <Pressable
              key={v || 'default'}
              testID={`kbset-tone-${v || 'default'}`}
              accessibilityRole="button"
              accessibilityState={{ selected: tone === v }}
              accessibilityLabel={v ? KS.withSkinTone('👋', v as SkinTone) : t('Padrão')}
              onPress={() => setTone(v as SkinTone)}
              style={[styles.tone, tone === v && styles.toneActive]}>
              <Text style={styles.toneEmoji}>{KS.withSkinTone('👋', v as SkinTone)}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <CardTitle>{t('E-mails guardados')}</CardTitle>
        <CardText>
          {t('Os e-mails que você digita ficam guardados para o teclado sugerir quando você começar a escrever de novo, mesmo com o corretor desligado. Toque no X para tirar um.')}
        </CardText>
        {emails.length ? (
          <View style={styles.chips}>
            {emails.map(e => (
              <View key={e} style={styles.chip}>
                <Text style={styles.chipText}>{e}</Text>
                <Pressable
                  testID={`kbset-email-${e}`}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('Tirar')} ${e}`}
                  hitSlop={8}
                  onPress={() => {
                    forgetEmail(e);
                    setEmails(savedEmails());
                  }}>
                  <Icon name="fechar" size={14} color={colors.textMuted} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.empty}>{t('Nenhum e-mail guardado ainda.')}</Text>
        )}
      </Card>

      <Card>
        <CardTitle>{t('Meu dicionário')}</CardTitle>
        <CardText>
          {t('Palavras que você marcou como certas (ou que o teclado aprendeu de tanto você usar), como nomes, gírias e produtos. Toque no X para tirar uma palavra marcada sem querer.')}
        </CardText>
        <ChoiceRow onCard options={LANGUAGES.map(l => ({ value: l.id, label: l.label }))} value={lang} onChange={setLang} />

        <View style={styles.addRow}>
          <TextInput
            testID="kbset-new-word"
            style={[styles.input, styles.flex]}
            value={newWord}
            onChangeText={setNewWord}
            placeholder={t('Acrescentar uma palavra')}
            placeholderTextColor={colors.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            onSubmitEditing={add}
            returnKeyType="done"
          />
          <Button label={t('Acrescentar')} variant="secondary" disabled={!newWord.trim()} onPress={add} />
        </View>

        {words.length ? (
          <>
            <Text style={styles.count}>{t('{n} palavras', { n: words.length })}</Text>
            <View style={styles.chips}>
              {words.map(w => (
                <View key={w.key} style={styles.chip}>
                  <Text style={styles.chipText}>{w.form}</Text>
                  <Pressable
                    testID={`kbset-remove-${w.key}`}
                    accessibilityRole="button"
                    accessibilityLabel={t('Tirar "{word}" do dicionário', { word: w.form })}
                    hitSlop={8}
                    onPress={() => remove(w.form)}>
                    <Icon name="fechar" size={14} color={colors.textMuted} />
                  </Pressable>
                </View>
              ))}
            </View>
          </>
        ) : (
          <Text style={styles.empty}>{t('Nenhuma palavra sua ainda neste idioma.')}</Text>
        )}
      </Card>

      <Card>
        <CardTitle>{t('Apagar o que o teclado aprendeu')}</CardTitle>
        <CardText>
          {t('Zera o seu dicionário e as palavras que o teclado aprendeu a sugerir, em todos os idiomas. As outras configurações ficam.')}
        </CardText>
        <View style={styles.clearRow}>
          <Button testID="kbset-clear-learned" label={t('Apagar tudo')} variant="secondary" onPress={clearLearned} />
        </View>
      </Card>
    </Page>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginTop: spacing.md },
  rowTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  rowText: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  label: { ...typography.label, color: colors.textMuted, marginTop: spacing.sm, marginBottom: spacing.xs },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.md },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: touchTarget,
    fontSize: 15,
  },
  signatureInput: { marginTop: spacing.md, paddingVertical: spacing.sm, minHeight: 72, textAlignVertical: 'top' },
  preview: { flexDirection: 'row', gap: 6, marginTop: spacing.md },
  previewKey: {
    flex: 1,
    borderRadius: radius.key,
    backgroundColor: colors.key,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewLabel: { color: colors.text },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.sm },
  orderText: { flex: 1, fontSize: 15, color: colors.text },
  orderBtn: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderArrow: { fontSize: 18, color: colors.text, fontWeight: '600' },
  disabled: { opacity: 0.35 },
  tones: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  tone: {
    width: touchTarget,
    height: touchTarget,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  toneActive: { borderColor: colors.primary },
  toneEmoji: { fontSize: 24 },
  clearRow: { flexDirection: 'row', marginTop: spacing.md },
  count: { ...typography.label, color: colors.textMuted, marginTop: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingLeft: spacing.md,
    paddingRight: spacing.sm,
    minHeight: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  chipText: { fontSize: 14, color: colors.text },
  empty: { fontSize: 14, color: colors.textMuted, marginTop: spacing.md },
}));
