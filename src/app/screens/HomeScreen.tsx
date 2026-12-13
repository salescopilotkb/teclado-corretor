/**
 * Início — cabeçalho (no App.tsx: logotipo, sino dos avisos e foto), saudação, o card do
 * teclado KEYCON (ativo ou não, e "Gerenciar teclado"), os atalhos para as seções em
 * cards (3 por linha) e o card "Organização do Teclado". O sino abre os avisos (os
 * primeiros passos que faltam e o tutorial).
 */
import { t } from '../../i18n';
import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Icon, IconTile } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { brand, makeStyles, radius, spacing, useColors } from '../../keyboard/theme';
import { getSegment } from '../../segments/segments';
import { Repo } from '../../storage/storage';
import { Button, Card, CardText, Page, ProgressBar, StatusChip, SubHeader } from '../components/ui';
import type { HomeAppId } from '../homeApps';
import { buildSteps } from '../onboarding/steps';
import type { OnboardingStep, StepTarget } from '../onboarding/steps';
import { isKeyboardReadyNow, KeyboardSetupScreen, KeyboardTestScreen, useKeyboardStatus } from './KeyboardSetupScreen';
import { ShortcutsManagerScreen } from './ShortcutsManagerScreen';
import { OverLimitBanner } from '../components/OverLimitBanner';
import { CardGlow, CoralTile, KeycapsArt, PhoneMenuArt } from '../components/HomeArt';

export type HomeSection = 'root' | 'install' | 'steps' | 'test' | 'shortcuts' | 'audios' | 'keyboard';
type OpenSection = Exclude<HomeSection, 'keyboard'>;

/** Destinos fora do Início (outras abas do app). */
export type AppTarget = Extract<StepTarget, 'account-data' | 'catalog'> | 'files' | 'keyboard-settings';

interface Props {
  onNavigate: (target: AppTarget) => void;
  /** Apps que abrem fora do Início (abas, planos, tutorial). */
  onOpenApp: (id: HomeAppId) => void;
  /** Abre direto num submenu (ex.: "Atalhos" tocado na barra). "keyboard" = instalar ou testar. */
  initialSection?: HomeSection;
  /** Apps que não valem para esta conta (ex.: Planos para quem usa a conta da empresa). */
  hidden: HomeAppId[];
}

/** Quantos primeiros passos faltam (a bolinha coral no sino do cabeçalho). */
export function usePendingSteps(segmentId: string | undefined): number {
  const keyboard = useKeyboardStatus();
  return buildSteps(getSegment(segmentId ?? Repo.getSegment()), keyboard.enabled).filter(s => !s.done).length;
}

export function HomeScreen({ onNavigate, onOpenApp, initialSection = 'root' }: Props) {
  const styles = useStyles();
  const [section, setSection] = useState<OpenSection>(() =>
    initialSection === 'keyboard' ? (isKeyboardReadyNow() ? 'test' : 'install') : initialSection,
  );
  const keyboard = useKeyboardStatus();
  const segment = getSegment(Repo.getSegment());
  const back = () => setSection('root');

  const go = (target: StepTarget) => {
    if (target === 'install' || target === 'test' || target === 'shortcuts') setSection(target);
    else onNavigate(target);
  };

  if (section === 'install') return <KeyboardSetupScreen onBack={back} />;
  if (section === 'shortcuts' || section === 'audios') {
    return (
      <View style={styles.flexOnly}>
        <View style={styles.subHeaderBar}>
          <SubHeader title={section === 'audios' ? t('Áudios') : t('Atalhos')} onBack={back} />
        </View>
        <ShortcutsManagerScreen initialTab={section === 'audios' ? 'audio' : 'text'} />
      </View>
    );
  }
  if (section === 'test') return <KeyboardTestScreen onBack={back} />;

  // Recalculado a cada volta ao Início (os submenus podem ter concluído passos)
  const steps = buildSteps(segment, keyboard.enabled);
  if (section === 'steps') return <StepsScreen steps={steps} onBack={back} onGo={go} onTutorial={() => onOpenApp('tutorial')} />;

  const keyboardReady = keyboard.selected === true || (keyboard.selected === null && steps[0].done);
  const open = (id: HomeAppId | 'audios') => {
    if (id === 'shortcuts' || id === 'audios') setSection(id);
    else if (id === 'keyboard') setSection(keyboardReady ? 'test' : 'install');
    else onOpenApp(id);
  };

  return <HomeRoot keyboardReady={keyboardReady} onOpen={open} onOrganize={() => onNavigate('keyboard-settings')} />;
}

interface Shortcut {
  id: HomeAppId | 'audios';
  icon: IconName;
  title: string;
  subtitle: string;
}

interface RootProps {
  keyboardReady: boolean;
  onOpen: (id: HomeAppId | 'audios') => void;
  onOrganize: () => void;
}

function HomeRoot({ keyboardReady, onOpen, onOrganize }: RootProps) {
  const colors = useColors();
  const styles = useStyles();
  const seller = Repo.getSeller();
  const segment = getSegment(seller.segment);
  const firstName = seller.name.trim().split(/\s+/)[0];
  const overline = seller.business || segment.label;

  const shortcuts: Shortcut[] = [
    { id: 'shortcuts', icon: 'mensagem', title: t('Mensagens'), subtitle: t('Respostas rápidas') },
    { id: 'products', icon: 'caixa', title: segment.terms.catalog, subtitle: t('Catálogo e mídias') },
    { id: 'audios', icon: 'ondaSom', title: t('Áudios'), subtitle: t('Áudios salvos') },
    { id: 'files', icon: 'foto', title: 'Locker', subtitle: t('Fotos e arquivos') },
    { id: 'clients', icon: 'clientes', title: t('Clientes'), subtitle: t('Seus contatos (CRM)') },
    { id: 'agenda', icon: 'calendario', title: t('Agenda'), subtitle: t('Compromissos') },
  ];
  const rows: Shortcut[][] = [shortcuts.slice(0, 3), shortcuts.slice(3, 6)];

  return (
    <Page>
      {/* Saudação: o ramo (ou o nome do negócio) em coral, com o tracinho na frente */}
      <View style={styles.greeting}>
        {overline ? (
          <View style={styles.overlineRow}>
            <View style={styles.overlineBar} />
            <Text style={styles.overline} numberOfLines={1}>
              {overline.toUpperCase()}
            </Text>
          </View>
        ) : null}
        <Text style={styles.hello} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>
          {firstName ? t('Olá, {firstName}', { firstName }) : t('Olá!')} 👋
        </Text>
        <Text style={styles.helloSub}>{t('O que vamos agilizar hoje?')}</Text>
      </View>

      {/* Passou do limite do plano: faltam X dias para escolher o que manter */}
      <OverLimitBanner />

      {/* Card do teclado: ativo (verde) ou ainda não; tocar leva a instalar ou testar */}
      <Pressable
        testID="home-app-keyboard"
        accessibilityRole="button"
        onPress={() => onOpen('keyboard')}
        style={({ pressed }) => [styles.hero, pressed && styles.pressed]}>
        <CardGlow from="left" />
        <KeycapsArt />
        <View style={styles.heroBody}>
          <CoralTile icon="teclado" width={52} height={52} iconSize={28} />
          <View style={styles.heroText}>
            <Text style={styles.heroTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {t('Seu teclado KEYCON')}
            </Text>
            <Text style={styles.heroSub} numberOfLines={2}>
              {t('Suas ferramentas em qualquer conversa.')}
            </Text>
            <View style={styles.heroRow}>
              <View style={[styles.status, !keyboardReady && styles.statusOff]}>
                <View style={[styles.statusDot, !keyboardReady && styles.statusDotOff]} />
                <Text style={[styles.statusText, !keyboardReady && styles.statusTextOff]}>
                  {keyboardReady ? t('Ativo') : t('Inativo')}
                </Text>
              </View>
              <View style={styles.heroDivider} />
              <Text style={styles.heroLink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                {keyboardReady ? t('Gerenciar teclado') : t('Ativar teclado')} →
              </Text>
            </View>
          </View>
        </View>
      </Pressable>

      {/* Atalhos para as seções: 3 por linha */}
      <View style={styles.grid}>
        {rows.map((row, r) => (
          <View key={r} style={styles.gridRow}>
            {row.map(item => (
              <Pressable
                key={item.id}
                testID={`home-app-${item.id}`}
                accessibilityRole="button"
                accessibilityLabel={`${item.title}. ${item.subtitle}`}
                onPress={() => onOpen(item.id)}
                style={({ pressed }) => [styles.tile, pressed && styles.pressed]}>
                <Icon name={item.icon} size={26} color={colors.primary} strokeWidth={1.8} />
                <View style={styles.tileTitleRow}>
                  <Text style={styles.tileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {item.title}
                  </Text>
                  <Icon name="avancar" size={14} color={colors.textSecondary} />
                </View>
                <Text style={styles.tileSub} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              </Pressable>
            ))}
          </View>
        ))}
      </View>

      {/* Organização do teclado: a ordem das abas do menu (Ajustes › Teclado) */}
      <View style={styles.organize}>
        <CardGlow from="right" strength={0.8} />
        <PhoneMenuArt />
        <CoralTile icon="camadas" width={54} height={38} iconSize={22} />
        <Text style={styles.organizeTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {t('Organização do Teclado')}
        </Text>
        <Text style={styles.organizeText}>
          {t('Defina a ordem das pastas, atalhos e conteúdos que aparecem no seu teclado.')}
        </Text>
        <Pressable
          testID="home-organize"
          accessibilityRole="button"
          onPress={onOrganize}
          style={({ pressed }) => [styles.organizeBtn, pressed && styles.pressed]}>
          <Icon name="ajustes" size={17} color="#FFFFFF" strokeWidth={1.9} />
          <Text style={styles.organizeBtnText}>{t('Organizar agora')}</Text>
          <Icon name="seta" size={17} color="#FFFFFF" strokeWidth={1.9} />
        </Pressable>
      </View>
    </Page>
  );
}

interface StepsProps {
  steps: OnboardingStep[];
  onBack: () => void;
  onGo: (target: StepTarget) => void;
  onTutorial: () => void;
}

/** Avisos (o sino do cabeçalho): os primeiros passos, um card por passo, e o tutorial. */
function StepsScreen({ steps, onBack, onGo, onTutorial }: StepsProps) {
  const colors = useColors();
  const styles = useStyles();
  const doneCount = steps.filter(s => s.done).length;
  return (
    <Page>
      <SubHeader title={t('Avisos')} onBack={onBack} />
      <OverLimitBanner />
      <Card>
        <View style={styles.rowBetween}>
          <CardText>
            {doneCount === steps.length ? t('Tudo pronto!') : t('{doneCount} de {length} concluídos', { doneCount, length: steps.length })}
          </CardText>
        </View>
        <ProgressBar value={doneCount / steps.length} />
      </Card>
      {steps.map(step => (
        <Card key={step.id}>
          <View style={styles.cardHead}>
            <IconTile name={step.icon} size={40} color={step.done ? colors.successText : undefined} />
            <View style={styles.flex}>
              <Text style={[styles.stepTitle, step.done && styles.stepTitleDone]}>{step.title}</Text>
              <Text style={styles.stepText}>{step.description}</Text>
            </View>
          </View>
          {step.done ? (
            <StatusChip done label={t('Concluído')} />
          ) : (
            <Button testID={`step-${step.id}`} label={step.actionLabel} variant="secondary" onPress={() => onGo(step.target)} />
          )}
        </Card>
      ))}
      <Card>
        <View style={styles.cardHead}>
          <IconTile name="info" size={40} />
          <View style={styles.flex}>
            <Text style={styles.stepTitle}>{t('Tutorial')}</Text>
            <Text style={styles.stepText}>{t('Veja de novo como usar o teclado e o app.')}</Text>
          </View>
        </View>
        <Button testID="steps-tutorial" label={t('Ver o tutorial')} variant="secondary" onPress={onTutorial} />
      </Card>
    </Page>
  );
}

const useStyles = makeStyles(colors => {
  const dark = colors.scheme === 'dark';
  const cardBorder = dark ? 'rgba(255, 255, 255, 0.09)' : 'rgba(36, 40, 51, 0.08)';
  return {
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    greeting: { gap: spacing.xs, paddingTop: spacing.xs },
    overlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
    overlineBar: { width: 3, height: 15, borderRadius: 2, backgroundColor: colors.primary },
    overline: { flexShrink: 1, fontSize: 12, fontWeight: '500', letterSpacing: 1.1, color: colors.primaryText },
    hello: { fontSize: 29, lineHeight: 36, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
    helloSub: { fontSize: 15, lineHeight: 20, color: colors.textSecondary },
    // Card do teclado
    hero: {
      borderRadius: 22,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: 'rgba(241, 120, 96, 0.55)',
      minHeight: 112,
      justifyContent: 'center',
    },
    heroBody: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg, paddingRight: 44 },
    heroText: { flex: 1, gap: 4 },
    heroTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
    heroSub: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
    heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
    heroDivider: { width: 1, height: 18, backgroundColor: cardBorder },
    heroLink: { flexShrink: 1, fontSize: 13, fontWeight: '700', color: colors.primaryText },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: 9,
      height: 26,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(34, 197, 94, 0.16)',
      borderWidth: 1,
      borderColor: 'rgba(34, 197, 94, 0.55)',
    },
    statusOff: { backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.55)' },
    statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#22C55E' },
    statusDotOff: { backgroundColor: colors.warning },
    statusText: { fontSize: 13, fontWeight: '600', color: dark ? '#E8FBEF' : '#15803D' },
    statusTextOff: { color: dark ? '#FDE7C2' : colors.warning },
    // Atalhos (3 por linha)
    grid: { gap: 10 },
    gridRow: { flexDirection: 'row', gap: 10 },
    tile: {
      flex: 1,
      minHeight: 92,
      padding: spacing.md,
      paddingTop: 14,
      gap: 3,
      borderRadius: 18,
      backgroundColor: dark ? 'rgba(30, 32, 38, 0.85)' : colors.surface,
      borderWidth: 1,
      borderColor: cardBorder,
      borderTopColor: dark ? 'rgba(255, 255, 255, 0.14)' : cardBorder,
    },
    tileTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 6 },
    tileTitle: { flex: 1, fontSize: 14.5, fontWeight: '700', color: colors.text },
    tileSub: { fontSize: 11.5, lineHeight: 15, color: colors.textSecondary },
    // Organização do teclado
    organize: {
      borderRadius: 24,
      overflow: 'hidden',
      padding: 18,
      gap: spacing.sm,
      minHeight: 190,
      borderWidth: 1,
      borderColor: cardBorder,
      borderTopColor: dark ? 'rgba(255, 255, 255, 0.16)' : cardBorder,
    },
    organizeTitle: { fontSize: 18, fontWeight: '700', color: colors.text, maxWidth: '75%' },
    organizeText: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, maxWidth: '56%' },
    organizeBtn: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      height: 40,
      paddingHorizontal: spacing.lg,
      marginTop: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: brand.coral,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.3)',
      shadowColor: brand.coral,
      shadowOpacity: 0.5,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 4 },
      elevation: 4,
    },
    organizeBtnText: { fontSize: 14, fontWeight: '600', color: '#FFFFFF' },
    // Avisos
    flex: { flex: 1, gap: spacing.xs },
    flexOnly: { flex: 1 },
    subHeaderBar: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    stepTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
    stepTitleDone: { color: colors.textMuted },
    stepText: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  };
});
