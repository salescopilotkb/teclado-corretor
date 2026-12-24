/**
 * Início — cabeçalho (no App.tsx: logotipo, sino dos avisos e foto), saudação, o card do
 * teclado KEYCON (ativo ou não, e "Gerenciar teclado"), os atalhos para as seções em
 * cards (3 por linha) e o card "Seu Locker". O sino abre os avisos (os
 * primeiros passos que faltam e o tutorial).
 */
import { t } from '../../i18n';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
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
import { CoralTile, KeycapsArt, LockerArt } from '../components/HomeArt';
import { GlowCard } from '../components/GlowCard';
import { TAB_BAR_SPACE } from '../components/LiquidTabBar';
import { HomeCarousel } from '../components/HomeCarousel';
import { TeamsInfoScreen } from './TeamsInfoScreen';
import { isTeamsOwner, openCompany } from '../../plans/plan';
import { usePlan } from '../../plans/usePlan';

export type HomeSection = 'root' | 'install' | 'steps' | 'test' | 'shortcuts' | 'audios' | 'record' | 'keyboard' | 'teams';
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
  if (section === 'shortcuts' || section === 'audios' || section === 'record') {
    return (
      <View style={styles.flexOnly}>
        <View style={styles.subHeaderBar}>
          <SubHeader title={section === 'shortcuts' ? t('Atalhos') : t('Áudios')} onBack={back} />
        </View>
        <ShortcutsManagerScreen initialTab={section === 'shortcuts' ? 'text' : 'audio'} recordNow={section === 'record'} />
      </View>
    );
  }
  if (section === 'test') return <KeyboardTestScreen onBack={back} />;
  // Página escondida (só pelo card do carrossel): o que o Pro faz por uma equipe
  if (section === 'teams') return <TeamsInfoScreen onBack={back} onManage={openCompany} onPlans={() => onOpenApp('plans')} />;

  // Recalculado a cada volta ao Início (os submenus podem ter concluído passos)
  const steps = buildSteps(segment, keyboard.enabled);
  if (section === 'steps') return <StepsScreen steps={steps} onBack={back} onGo={go} onTutorial={() => onOpenApp('tutorial')} />;

  const keyboardReady = keyboard.selected === true || (keyboard.selected === null && steps[0].done);
  const open = (id: HomeAppId | 'audios') => {
    if (id === 'shortcuts' || id === 'audios') setSection(id);
    // Teclado ativo: "Gerenciar teclado" leva às configurações do teclado; inativo, a ativar
    else if (id === 'keyboard') {
      if (keyboardReady) onNavigate('keyboard-settings');
      else setSection('install');
    } else onOpenApp(id);
  };

  return (
    <HomeRoot
      keyboardReady={keyboardReady}
      onOpen={open}
      onOpenLocker={() => onOpenApp('files')}
      onOpenTeams={() => setSection('teams')}
    />
  );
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
  /** Abre o Locker do app (aba Locker). */
  onOpenLocker: () => void;
  /** A página do KEYCON Teams (card do carrossel). */
  onOpenTeams: () => void;
}

function HomeRoot({ keyboardReady, onOpen, onOpenLocker, onOpenTeams }: RootProps) {
  const colors = useColors();
  const styles = useStyles();
  // Pro e Enterprise (a conta que assina): o botão do card do Locker vira "Teams"
  const plan = usePlan();
  const teamsOwner = isTeamsOwner(plan);
  // Funcionário de uma empresa já está no Teams: o card que apresenta o plano não aparece
  const showTeamsCard = plan.role !== 'dependent';
  const seller = Repo.getSeller();
  const segment = getSegment(seller.segment);
  const firstName = seller.name.trim().split(/\s+/)[0];
  const overline = seller.business || segment.label;

  const shortcuts: Shortcut[] = [
    { id: 'shortcuts', icon: 'mensagem', title: t('Mensagens'), subtitle: t('Respostas rápidas') },
    { id: 'products', icon: 'caixa', title: segment.terms.catalog, subtitle: t('Catálogo e mídias') },
    { id: 'audios', icon: 'ondaSom', title: t('Áudios'), subtitle: t('Áudios salvos') },
    // O Locker já está no menu de baixo e no card "Seu Locker": aqui entra o teclado
    { id: 'keyboard', icon: 'teclado', title: t('Teclado'), subtitle: t('Ativar e organizar') },
    { id: 'clients', icon: 'clientes', title: t('Clientes'), subtitle: t('Seus contatos (CRM)') },
    { id: 'agenda', icon: 'calendario', title: t('Agenda'), subtitle: t('Compromissos') },
  ];
  const rows: Shortcut[][] = [shortcuts.slice(0, 3), shortcuts.slice(3, 6)];

  return (
    <ScrollView style={styles.page} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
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

      {/* Carrossel: o card do teclado (ativo ou não) e o do KEYCON Teams; passa sozinho para o lado */}
      <HomeCarousel
        testID="home-carousel"
        slides={[
          <GlowCard
            key="keyboard"
            variant="coral"
            radius={20}
            glow={1.2}
            testID="home-app-keyboard"
            onPress={() => onOpen('keyboard')}
            contentStyle={styles.hero}>
            <KeycapsArt />
            <View style={styles.heroBody}>
              <CoralTile icon="teclado" width={48} height={48} iconSize={26} />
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
          </GlowCard>,
          showTeamsCard ? (
          <GlowCard
            key="teams"
            variant="ember"
            radius={20}
            glow={1.2}
            testID="home-teams-card"
            onPress={onOpenTeams}
            contentStyle={styles.hero}>
            <View style={styles.heroBody}>
              <CoralTile icon="clientes" width={48} height={48} iconSize={26} />
              <View style={styles.heroText}>
                <Text style={styles.heroTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  KEYCON Teams
                </Text>
                <Text style={styles.heroSub} numberOfLines={2}>
                  {t('Sua equipe vendendo junto, com o material da empresa no teclado.')}
                </Text>
                <View style={styles.heroRow}>
                  <Text style={styles.heroLink} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                    {teamsOwner ? t('Ver o que o Teams faz') : t('Conhecer o plano Pro')} →
                  </Text>
                </View>
              </View>
            </View>
          </GlowCard>
          ) : null,
        ]}
      />

      {/* Atalhos para as seções: 3 por linha */}
      <View style={styles.grid}>
        {rows.map((row, r) => (
          <View key={r} style={styles.gridRow}>
            {row.map(item => (
              <GlowCard
                key={item.id}
                radius={14}
                glow={0.7}
                testID={`home-app-${item.id}`}
                accessibilityLabel={`${item.title}. ${item.subtitle}`}
                onPress={() => onOpen(item.id)}
                style={styles.tileOuter}
                contentStyle={styles.tile}>
                {/* Numa View: na web, o fundo (absoluto) ficaria por cima do ícone */}
                <View>
                  <Icon name={item.icon} size={25} color={colors.primary} strokeWidth={1.8} />
                </View>
                <View style={styles.tileTitleRow}>
                  <Text style={styles.tileTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                    {item.title}
                  </Text>
                  <Icon name="avancar" size={14} color={colors.text} strokeWidth={1.8} />
                </View>
                <Text style={styles.tileSub} numberOfLines={2}>
                  {item.subtitle}
                </Text>
              </GlowCard>
            ))}
          </View>
        ))}
      </View>

      {/* Seu Locker: fotos, vídeos e arquivos para mandar pelo teclado (abre o Locker do app) */}
      <GlowCard variant="ember" radius={20} glow={1.1} onPress={onOpenLocker} testID="home-locker-card" contentStyle={styles.organize}>
        <LockerArt />
        <CoralTile icon="pasta" width={48} height={31} iconSize={19} />
        <Text style={styles.organizeTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {t('Seu Locker')}
        </Text>
        <Text style={styles.organizeText}>
          {t('Fotos, vídeos e arquivos de qualquer tamanho, prontos para enviar pelo teclado.')}
        </Text>
        {/* "Locker" já está no card e no menu: no Pro o botão é o da equipe (Teams) */}
        <Pressable
          testID={teamsOwner ? 'home-teams' : 'home-locker'}
          accessibilityRole="button"
          onPress={teamsOwner ? openCompany : onOpenLocker}
          style={({ pressed }) => [styles.organizeBtn, pressed && styles.pressed]}>
          <Icon name={teamsOwner ? 'clientes' : 'pasta'} size={15} color="#FFFFFF" strokeWidth={1.9} />
          <Text style={styles.organizeBtnText}>{teamsOwner ? 'Teams' : t('Abrir')}</Text>
          <Icon name="seta" size={15} color="#FFFFFF" strokeWidth={1.9} />
        </Pressable>
      </GlowCard>
    </ScrollView>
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
    page: { flex: 1 },
    /** Os cards encostam mais nas bordas (12); os textos ficam mais para dentro (24), como no layout. */
    pageContent: { paddingHorizontal: 12, paddingTop: spacing.xs, paddingBottom: TAB_BAR_SPACE + spacing.lg, gap: 14 },
    greeting: { gap: 2, paddingHorizontal: 12, paddingBottom: spacing.xs },
    overlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
    overlineBar: { width: 3, height: 15, borderRadius: 2, backgroundColor: colors.primary },
    overline: { flexShrink: 1, fontSize: 12.5, fontWeight: '500', letterSpacing: 1, color: colors.primaryText },
    hello: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
    helloSub: { fontSize: 15.5, lineHeight: 21, color: colors.textSecondary },
    // Card do teclado
    hero: {
      minHeight: 108,
      justifyContent: 'center',
    },
    heroBody: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: spacing.lg, paddingLeft: spacing.lg, paddingRight: 84 },
    heroText: { flex: 1, gap: 4 },
    heroTitle: { fontSize: 16.5, fontWeight: '700', color: colors.text },
    heroSub: { fontSize: 11.5, lineHeight: 15, color: colors.textSecondary },
    heroRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs },
    heroDivider: { width: 1, height: 18, backgroundColor: cardBorder },
    heroLink: { flexShrink: 1, fontSize: 12.5, fontWeight: '600', color: dark ? '#F6A68F' : colors.primaryText },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      paddingHorizontal: 8,
      height: 23,
      borderRadius: radius.pill,
      backgroundColor: 'rgba(22, 120, 52, 0.55)',
      borderWidth: 1,
      borderColor: 'rgba(52, 211, 104, 0.8)',
    },
    statusOff: { backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.55)' },
    statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#3BE37A' },
    statusDotOff: { backgroundColor: colors.warning },
    statusText: { fontSize: 12, fontWeight: '600', color: dark ? '#E8FBEF' : '#15803D' },
    statusTextOff: { color: dark ? '#FDE7C2' : colors.warning },
    // Atalhos (3 por linha)
    grid: { gap: 10 },
    gridRow: { flexDirection: 'row', gap: 10 },
    tileOuter: { flex: 1 },
    tile: {
      minHeight: 84,
      paddingHorizontal: 14,
      paddingTop: 12,
      paddingBottom: 12,
      gap: 2,
    },
    tileTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 1, marginTop: 8 },
    tileTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: colors.text },
    tileSub: { fontSize: 11, lineHeight: 14, color: colors.textSecondary },
    // Seu Locker
    organize: {
      padding: 18,
      paddingTop: 16,
      gap: 7,
      minHeight: 180,
    },
    organizeTitle: { fontSize: 16, fontWeight: '700', color: colors.text, maxWidth: '62%', marginTop: 2 },
    organizeText: { fontSize: 12, lineHeight: 16, color: colors.textSecondary, maxWidth: '44%' },
    organizeBtn: {
      alignSelf: 'flex-start',
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      height: 34,
      paddingHorizontal: 14,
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
    organizeBtnText: { fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' },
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
