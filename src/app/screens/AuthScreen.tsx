import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { AuthError, requestPasswordReset, signIn, signUp } from '../../services/auth';
import type { SegmentId } from '../../types';
import { SegmentPicker } from '../components/SegmentPicker';
import { KeyconLogo } from '../../keyboard/components/KeyconLogo';
import { brand, coralGlass, glassBorder, makeStyles, onCoralText, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { CoralSheen } from '../components/ui';
import { getLanguage, setLanguage, t } from '../../i18n';
import type { Lang } from '../../i18n';
import { defaultMarketFor, getMarket } from '../../i18n/markets';
import { marketPhoneIso, maskPhoneInput } from '../../crm/phoneCountry';
import type { MarketId } from '../../i18n/markets';
import { useLanguage } from '../../i18n/useLanguage';
import { LanguagePicker, MarketPicker } from '../components/LanguagePickers';
import { ProfilePhoto } from '../components/ProfilePhoto';
import { chooseAvatar, setPendingAvatar } from '../../profile/avatar';
import type { LocalMedia } from '../../services/mediaUpload';

interface Props {
  onSuccess: () => void;
}

export function AuthScreen({ onSuccess }: Props) {
  const colors = useColors();
  const styles = useStyles();
  const [isRegister, setIsRegister] = useState(false);
  /** Tela de "Esqueci a senha" (só o e-mail). */
  const [forgot, setForgot] = useState(false);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  /** Foto de perfil escolhida na criação da conta (sobe no primeiro login). */
  const [photo, setPhoto] = useState<LocalMedia | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [business, setBusiness] = useState('');
  const [phone, setPhone] = useState('');
  const [segment, setSegment] = useState<SegmentId | null>(null);
  // Idioma: muda a tela na hora. Mercado: segue o idioma até a pessoa escolher outro
  const language = useLanguage();
  const [market, setMarket] = useState<MarketId>(() => defaultMarketFor(getLanguage()));
  const [marketTouched, setMarketTouched] = useState(false);

  const chooseLanguage = (lang: Lang) => {
    setLanguage(lang);
    if (!marketTouched) setMarket(defaultMarketFor(lang));
  };

  const sendReset = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      Alert.alert(t('Atenção'), t('Informe um e-mail válido.'));
      return;
    }
    setLoading(true);
    try {
      await requestPasswordReset(clean);
      Alert.alert(
        t('Confira seu e-mail'),
        `${t('Se existir uma conta com {email}, o link para criar a senha nova chega em alguns minutos. Olhe também a caixa de spam.', { email: clean })}\n\n${t('O link abre uma página da KEYCON no navegador, onde você cria a senha nova. Depois, volte e entre aqui com ela.')}`,
      );
      setForgot(false);
      setPassword('');
    } catch (e) {
      Alert.alert(t('Não foi possível continuar'), e instanceof AuthError ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!email.trim() || !password) {
      Alert.alert(t('Atenção'), t('Preencha o e-mail e a senha.'));
      return;
    }

    if (isRegister && !name.trim()) {
      Alert.alert(t('Atenção'), t('Preencha seu nome.'));
      return;
    }

    if (isRegister && !segment) {
      Alert.alert(t('Atenção'), t('Escolha o ramo do seu negócio. Se não encontrar o seu, escolha "Outro".'));
      return;
    }

    if (isRegister && password.length < 6) {
      Alert.alert(t('Atenção'), t('A senha precisa ter pelo menos 6 caracteres.'));
      return;
    }

    setLoading(true);
    try {
      if (!isRegister) {
        await signIn(email, password);
        onSuccess();
        return;
      }

      const result = await signUp({
        email,
        password,
        name: name.trim(),
        business: business.trim(),
        phone: phone.trim(),
        segment: segment ?? 'general',
        language,
        market,
      });
      // A foto escolhida sobe no primeiro login (já agora, se a conta entrou direto)
      setPendingAvatar(photo);
      if (result === 'signed_in') {
        onSuccess();
      } else {
        Alert.alert(
          t('Confirme seu e-mail'),
          t('Enviamos um link de confirmação para {email}. Abra o e-mail, toque no link e depois entre aqui com seu e-mail e senha.', { email: email.trim() }),
        );
        setIsRegister(false);
        setPassword('');
      }
    } catch (e) {
      Alert.alert(t('Não foi possível continuar'), e instanceof AuthError ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" automaticallyAdjustKeyboardInsets>
      {/* Abertura: grafite com brilho coral e o logotipo (manual de marca) */}
      <View style={styles.hero}>
        <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
          <Defs>
            <RadialGradient id="authGlow" cx="88%" cy="0%" r="85%" fx="88%" fy="0%">
              <Stop offset="0" stopColor={brand.coral} stopOpacity={0.6} />
              <Stop offset="0.45" stopColor={brand.coral} stopOpacity={0.18} />
              <Stop offset="1" stopColor={brand.coral} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#authGlow)" />
        </Svg>
        {/* Logotipo oficial com slogan (texto claro: o fundo aqui é sempre grafite) */}
        <KeyconLogo size={64} slogan textTone="light" />
      </View>

      <View style={styles.body}>
        {/* Idioma do app (vale também para quem só vai entrar) */}
        <View style={styles.languageRow}>
          <LanguagePicker value={language} onChange={chooseLanguage} />
        </View>

        <View style={styles.header}>
          <Text style={styles.title}>
            {forgot ? t('Esqueci a senha') : isRegister ? t('Crie sua conta') : t('Entre na sua conta')}
          </Text>
          <Text style={styles.subtitle}>
            {forgot
              ? t('Digite o e-mail da sua conta. Vamos mandar um link para você criar uma senha nova.')
              : t('Seus produtos, fotos e atalhos ficam sincronizados com o teclado.')}
          </Text>
        </View>

        {forgot ? (
          <View style={styles.formCard}>
            <Text style={styles.label}>{t('E-mail')}</Text>
            <TextInput
              testID="forgot-email"
              style={styles.input}
              placeholder={t('seu@email.com.br')}
              placeholderTextColor={colors.textMuted}
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
            />
            <Pressable
              testID="forgot-send"
              style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, loading && styles.submitBtnDisabled]}
              disabled={loading}
              onPress={sendReset}>
              <CoralSheen />
              {loading ? <ActivityIndicator color={colors.onPrimary} /> : <Text style={styles.submitBtnText}>{t('Enviar o link')}</Text>}
            </Pressable>
            <Pressable accessibilityRole="button" hitSlop={8} style={styles.linkBtnCenter} onPress={() => setForgot(false)}>
              <Text style={styles.linkText}>{t('Voltar para Entrar')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.tabToggle}>
              <Pressable
                style={[styles.toggleBtn, !isRegister && styles.toggleBtnActive]}
                onPress={() => setIsRegister(false)}>
                <Text style={[styles.toggleText, !isRegister && styles.toggleTextActive]}>
                  {t('Entrar')}</Text>
              </Pressable>
              <Pressable
                style={[styles.toggleBtn, isRegister && styles.toggleBtnActive]}
                onPress={() => setIsRegister(true)}>
                <Text style={[styles.toggleText, isRegister && styles.toggleTextActive]}>
                  {t('Criar conta')}</Text>
              </Pressable>
            </View>

            <View style={styles.formCard}>
              {isRegister && (
                <>
                  {/* Foto de perfil (opcional): topo do app e página dos links das pastas */}
                  <Pressable
                    testID="signup-photo"
                    accessibilityRole="button"
                    accessibilityLabel={t('Adicionar foto de perfil')}
                    style={styles.photoRow}
                    onPress={() => chooseAvatar().then(m => m && setPhoto(m)).catch(() => {})}>
                    <ProfilePhoto uri={photo?.uri} name={name || '+'} size={64} />
                    <View style={styles.photoText}>
                      <Text style={styles.photoTitle}>{photo ? t('Trocar foto de perfil') : t('Adicionar foto de perfil')}</Text>
                      <Text style={styles.photoHint}>{t('Opcional. Aparece no app e nos links das pastas que você envia aos clientes.')}</Text>
                    </View>
                  </Pressable>
                  <Text style={styles.label}>{t('Nome Completo')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('Ex: Ana Souza')}
                    placeholderTextColor={colors.textMuted}
                    value={name}
                    onChangeText={setName}
                  />
                </>
              )}

              <Text style={styles.label}>{t('E-mail')}</Text>
              <TextInput
                style={styles.input}
                placeholder={t('seu@email.com.br')}
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={setEmail}
              />

              <Text style={styles.label}>{t('Senha')}</Text>
              <TextInput
                style={styles.input}
                placeholder={isRegister ? t('Crie uma senha (mínimo 6 caracteres)') : t('Sua senha de acesso')}
                placeholderTextColor={colors.textMuted}
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
              {!isRegister ? (
                <Pressable testID="forgot-open" accessibilityRole="button" hitSlop={8} style={styles.linkBtn} onPress={() => setForgot(true)}>
                  <Text style={styles.linkText}>{t('Esqueci a senha')}</Text>
                </Pressable>
              ) : null}

              {isRegister && (
                <>
                  <Text style={styles.label}>{t('Nome do negócio (opcional)')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('Ex: Bella Store')}
                    placeholderTextColor={colors.textMuted}
                    value={business}
                    onChangeText={setBusiness}
                  />

                  <Text style={styles.label}>{t('Telefone com WhatsApp')}</Text>
                  <TextInput
                    style={styles.input}
                    placeholder={t('Ex: {phone}', { phone: getMarket(market).phoneExample })}
                    placeholderTextColor={colors.textMuted}
                    keyboardType="phone-pad"
                    value={phone}
                    onChangeText={text => setPhone(prev => maskPhoneInput(marketPhoneIso(market), prev, text))}
                  />

                  <Text style={styles.label}>{t('Onde você vende?')}</Text>
                  <Text style={styles.hint}>
                    {t('Define a moeda dos preços e o idioma das mensagens que vão para os seus clientes.')}
                  </Text>
                  <MarketPicker
                    value={market}
                    onChange={id => {
                      setMarket(id);
                      setMarketTouched(true);
                    }}
                  />

                  <Text style={styles.label}>{t('Qual é o seu ramo?')}</Text>
                  <Text style={styles.hint}>
                    {t('O app se adapta ao seu negócio: nomes, campos dos produtos e funil de clientes. Dá para trocar depois na tela Conta.')}</Text>
                  <SegmentPicker value={segment} onChange={setSegment} />
                </>
              )}

              <Pressable
                style={({ pressed }) => [styles.submitBtn, pressed && styles.submitBtnPressed, loading && styles.submitBtnDisabled]}
                disabled={loading}
                onPress={handleSubmit}>
                <CoralSheen />
                {loading ? (
                  <ActivityIndicator color={colors.onPrimary} />
                ) : (
                  <Text style={styles.submitBtnText}>
                    {isRegister ? t('Criar conta e entrar') : t('Entrar')}
                  </Text>
                )}
              </Pressable>
            </View>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const useStyles = makeStyles(colors => ({
  photoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginBottom: spacing.sm },
  photoText: { flex: 1, gap: 2 },
  photoTitle: { fontSize: 15, fontWeight: '600', color: colors.primaryText },
  photoHint: { fontSize: 12, color: colors.textMuted },
  container: { flex: 1, backgroundColor: colors.bg },
  content: { paddingBottom: spacing.xxl },
  hero: {
    alignItems: 'center',
    paddingTop: spacing.xxl + spacing.lg,
    paddingBottom: spacing.xxl,
    backgroundColor: brand.graphite,
    borderBottomLeftRadius: radius.xl + 4,
    borderBottomRightRadius: radius.xl + 4,
    overflow: 'hidden',
  },
  body: { padding: spacing.lg },
  languageRow: { marginBottom: spacing.md },
  header: { marginBottom: spacing.md, marginTop: spacing.sm },
  title: {
    ...typography.h2,
    color: colors.text,
    marginBottom: spacing.xs,
  },
  subtitle: {
    ...typography.body,
    color: colors.textMuted,
  },
  tabToggle: {
    flexDirection: 'row',
    gap: spacing.xs,
    padding: spacing.xs,
    marginBottom: spacing.lg,
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    borderRadius: radius.md,
  },
  toggleBtn: {
    flex: 1,
    minHeight: 40,
    justifyContent: 'center',
    borderRadius: radius.sm,
    alignItems: 'center',
  },
  toggleBtnActive: {
    backgroundColor: colors.primarySoft,
  },
  toggleText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textMuted,
  },
  toggleTextActive: {
    color: colors.primaryText,
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: colors.surface,
    ...glassBorder(colors),
    padding: spacing.lg,
    borderRadius: radius.xl,
    gap: spacing.sm,
  },
  label: {
    ...typography.label,
    color: colors.textSecondary,
    marginTop: spacing.xs,
  },
  hint: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.textMuted,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    minHeight: touchTarget + 4,
    fontSize: 15,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    minHeight: touchTarget + 4,
    justifyContent: 'center',
    borderRadius: colors.glass ? radius.pill : radius.md,
    alignItems: 'center',
    marginTop: spacing.md,
    ...coralGlass(colors),
  },
  submitBtnPressed: {
    backgroundColor: colors.primaryStrong,
  },
  submitBtnDisabled: {
    opacity: 0.7,
  },
  linkBtn: { alignSelf: 'flex-end', paddingVertical: spacing.xs },
  linkBtnCenter: { alignSelf: 'center', paddingVertical: spacing.sm, marginTop: spacing.xs },
  linkText: { fontSize: 14, fontWeight: '600', color: colors.primaryText },
  submitBtnText: {
    ...onCoralText,
    color: colors.onPrimary,
    fontSize: 16,
    fontWeight: '600',
  },
}));
