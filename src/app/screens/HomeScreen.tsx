/**
 * Início — cabeçalho (no App.tsx: logotipo, sino dos avisos e foto), saudação com o estado do
 * teclado, o card grande do Locker, os cards Teams e Produtos, e quatro atalhos (Mensagens,
 * Áudios, Agenda e CRM). As peças 3D ficam em components/HomeScenes. O sino abre os avisos (os
 * primeiros passos que faltam e o tutorial).
 */
import { t } from '../../i18n';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { brand, makeStyles, onCoralText, radius, spacing, touchTarget, useColors } from '../../keyboard/theme';
import { getSegment } from '../../segments/segments';
import { Repo } from '../../storage/storage';
import { Button, Card, CardText, Page, ProgressBar, StatusChip, SubHeader } from '../components/ui';
import type { HomeAppId } from '../homeApps';
import { buildSteps } from '../onboarding/steps';
import type { OnboardingStep, StepTarget } from '../onboarding/steps';
import { isKeyboardReadyNow, KeyboardSetupScreen, KeyboardTestScreen, useKeyboardStatus } from './KeyboardSetupScreen';
import { ShortcutsManagerScreen } from './ShortcutsManagerScreen';
import { OverLimitBanner } from '../components/OverLimitBanner';
import { CoralTile } from '../components/HomeArt';
import { LockerScene, ProductsScene, TeamsScene } from '../components/HomeScenes';
import { useMotionAllowed } from '../hooks/useMotion';
import { IconTile } from '../components/GlassBits';
import { GlowCard } from '../components/GlowCard';
import { MuseCard } from '../components/MuseCard';
import { TAB_BAR_SPACE } from '../components/LiquidTabBar';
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
  /** Entrou num submenu ou voltou: a barra de baixo acompanha. */
  onSection?: (section: HomeSection) => void;
  /** Apps que não valem para esta conta (ex.: Planos para quem usa a conta da empresa). */
  hidden: HomeAppId[];
  /** O Início está à vista (sem os planos por cima)? Escondido, as peças param. */
  visible?: boolean;
}

/** Quantos primeiros passos faltam (a bolinha coral no sino do cabeçalho). */
export function usePendingSteps(segmentId: string | undefined): number {
  const keyboard = useKeyboardStatus();
  return buildSteps(getSegment(segmentId ?? Repo.getSegment()), keyboard.enabled).filter(s => !s.done).length;
}

export function HomeScreen({ onNavigate, onOpenApp, initialSection = 'root', onSection, visible = true }: Props) {
  const styles = useStyles();
  const [section, showSection] = useState<OpenSection>(() =>
    initialSection === 'keyboard' ? (isKeyboardReadyNow() ? 'test' : 'install') : initialSection,
  );
  const keyboard = useKeyboardStatus();
  const segment = getSegment(Repo.getSegment());
  const setSection = (next: OpenSection) => {
    showSection(next);
    onSection?.(next);
  };
  const back = () => setSection('root');

  const go = (target: StepTarget) => {
    if (target === 'install' || target === 'test' || target === 'shortcuts') setSection(target);
    else onNavigate(target);
  };

  if (section === 'install') return <KeyboardSetupScreen onBack={back} />;
  if (section === 'shortcuts' || section === 'audios' || section === 'record') {
    return (
      <View style={styles.flexOnly}>
        <ShortcutsManagerScreen initialTab={section === 'shortcuts' ? 'text' : 'audio'} toRecord={section === 'record'} onBack={back} />
      </View>
    );
  }
  if (section === 'test') return <KeyboardTestScreen onBack={back} />;
  // Página escondida (só pelo card Teams): o que o Pro faz por uma equipe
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
      visible={visible}
      keyboardReady={keyboardReady}
      onOpen={open}
      onOpenLocker={() => onOpenApp('files')}
      onOpenTeams={() => setSection('teams')}
    />
  );
}

/** A partir desta altura de tela os cards ficam mais altos. */
const TALL = 880;

interface RootProps {
  visible: boolean;
  keyboardReady: boolean;
  onOpen: (id: HomeAppId | 'audios') => void;
  /** Abre o Locker do app (aba Locker). */
  onOpenLocker: () => void;
  /** A página do KEYCON Teams, para quem ainda não tem uma equipe. */
  onOpenTeams: () => void;
}

function HomeRoot({ visible, keyboardReady, onOpen, onOpenLocker, onOpenTeams }: RootProps) {
  const tall = useWindowDimensions().height >= TALL;
  const colors = useColors();
  const styles = useStyles();
  const play = useMotionAllowed() && visible;
  const plan = usePlan();
  const seller = Repo.getSeller();
  const segment = getSegment(seller.segment);
  const firstName = seller.name.trim().split(/\s+/)[0];
  const overline = seller.business || segment.label;

  // Teams: quem assina administra a equipe; quem é da equipe vai ao material da empresa (no
  // Locker); quem ainda não tem equipe conhece o Teams
  const openTeams = isTeamsOwner(plan) ? openCompany : plan.role === 'dependent' ? onOpenLocker : onOpenTeams;

  const quick: Array<{ id: HomeAppId | 'audios'; icon: IconName; title: string }> = [
    { id: 'shortcuts', icon: 'mensagem', title: t('Mensagens') },
    { id: 'audios', icon: 'ondaSom', title: t('Áudios') },
    { id: 'agenda', icon: 'calendario', title: t('Agenda') },
    { id: 'clients', icon: 'clientes', title: 'CRM' },
  ];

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
        {/* Ativo: abre as configurações do teclado; inativo: ensina a ativar */}
        <Pressable
          testID="home-app-keyboard"
          accessibilityRole="button"
          accessibilityHint={keyboardReady ? t('Gerenciar teclado') : t('Ativar teclado')}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          onPress={() => onOpen('keyboard')}
          style={({ pressed }) => [styles.status, !keyboardReady && styles.statusOff, pressed && styles.pressed]}>
          <View style={[styles.statusDot, !keyboardReady && styles.statusDotOff]} />
          <Text style={[styles.statusText, !keyboardReady && styles.statusTextOff]}>{keyboardReady ? t('Teclado ativo') : t('Ativar teclado')}</Text>
        </Pressable>
      </View>

      {/* Passou do limite do plano: faltam X dias para escolher o que manter */}
      <OverLimitBanner />

      {/* Muse: o convite para conectar ou, já conectado, a conversa no WhatsApp */}
      <MuseCard />

      <GlowCard
        variant="hero"
        radius={20}
        glow={1.1}
        onPress={onOpenLocker}
        testID="home-locker-card"
        accessibilityLabel={`Locker. ${t('Seus arquivos e mídias sempre à mão.')}`}
        contentStyle={[styles.hero, tall && styles.heroTall]}>
        <LockerScene play={play} />
        <View style={styles.heroCopy}>
          <CoralTile icon="pasta" width={44} height={38} iconSize={22} />
          <Text style={styles.heroTitle}>Locker</Text>
          <Text style={styles.heroText}>{t('Seus arquivos e mídias sempre à mão.')}</Text>
          <View style={styles.cta}>
            <Text style={styles.ctaText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
              {t('Acessar Locker')}
            </Text>
            <Icon name="seta" size={15} color="#FFFFFF" strokeWidth={2} />
          </View>
        </View>
      </GlowCard>

      <View style={styles.pair}>
        <SceneCard testID="home-teams-card" icon="clientes" title="Teams" text={t('Sua equipe no teclado.')} onPress={openTeams}>
          <TeamsScene play={play} />
        </SceneCard>
        <SceneCard testID="home-app-products" icon="caixa" title={segment.terms.catalog} text={t('Catálogo e materiais.')} onPress={() => onOpen('products')}>
          <ProductsScene play={play} />
        </SceneCard>
      </View>

      <View style={styles.quick}>
        {quick.map(item => (
          <GlowCard
            key={item.id}
            radius={14}
            glow={0}
            testID={`home-app-${item.id}`}
            accessibilityLabel={item.title}
            onPress={() => onOpen(item.id)}
            style={styles.quickOuter}
            contentStyle={styles.quickTile}>
            <Icon name={item.icon} size={23} color={colors.primary} strokeWidth={1.7} />
            <Text style={styles.quickText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
              {item.title}
            </Text>
          </GlowCard>
        ))}
      </View>
    </ScrollView>
  );
}

interface SceneCardProps {
  testID: string;
  icon: IconName;
  title: string;
  text: string;
  onPress: () => void;
  /** A peça 3D, na metade de baixo. */
  children: React.ReactNode;
}

/** Card alto, com a peça 3D embaixo e a setinha no canto (Teams e Produtos). */
function SceneCard({ testID, icon, title, text, onPress, children }: SceneCardProps) {
  const colors = useColors();
  const styles = useStyles();
  // Tela estreita: a frase quebra em duas linhas, e a peça precisa descer um pouco
  const { width, height } = useWindowDimensions();
  const narrow = width < 380;
  return (
    <GlowCard
      variant="scene"
      radius={20}
      glow={0.8}
      testID={testID}
      accessibilityLabel={`${title}. ${text}`}
      onPress={onPress}
      style={styles.sceneOuter}
      contentStyle={[styles.scene, height >= TALL && styles.sceneTall, narrow && styles.sceneNarrow]}>
      {children}
      <View style={styles.sceneCopy}>
        <Icon name={icon} size={26} color={colors.primary} strokeWidth={1.7} />
        <Text style={styles.sceneTitle} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {title}
        </Text>
        <Text style={styles.sceneText} numberOfLines={2}>
          {text}
        </Text>
      </View>
      <View style={styles.sceneArrow}>
        <Icon name="seta" size={16} color="#FFFFFF" strokeWidth={2} />
      </View>
    </GlowCard>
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
  return {
    pressed: { opacity: 0.85, transform: [{ scale: 0.985 }] },
    page: { flex: 1 },
    /** Os cards encostam mais nas bordas (12); os textos ficam mais para dentro (24), como no layout. */
    pageContent: { paddingHorizontal: 12, paddingTop: spacing.xs, paddingBottom: TAB_BAR_SPACE + spacing.lg, gap: 11 },
    greeting: { gap: 2, paddingHorizontal: 12, paddingBottom: spacing.xs },
    overlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.xs },
    overlineBar: { width: 3, height: 15, borderRadius: 2, backgroundColor: colors.primary },
    overline: { flexShrink: 1, fontSize: 12.5, fontWeight: '500', letterSpacing: 1, color: colors.primaryText },
    hello: { fontSize: 27, lineHeight: 34, fontWeight: '700', letterSpacing: -0.4, color: colors.text },
    status: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 7,
      paddingHorizontal: 11,
      height: 29,
      marginTop: 6,
      borderRadius: radius.pill,
      backgroundColor: dark ? 'rgba(22, 120, 52, 0.55)' : 'rgba(34, 160, 80, 0.14)',
      borderWidth: 1,
      borderColor: dark ? 'rgba(52, 211, 104, 0.8)' : 'rgba(21, 128, 61, 0.45)',
    },
    statusOff: { backgroundColor: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.55)' },
    statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: dark ? '#3BE37A' : '#16A34A' },
    statusDotOff: { backgroundColor: colors.warning },
    statusText: { fontSize: 12, fontWeight: '600', color: dark ? '#E8FBEF' : '#15803D' },
    statusTextOff: { color: dark ? '#FDE7C2' : colors.warning },
    // Locker (o card grande): o texto fica na metade esquerda, a pasta na direita
    hero: { minHeight: 206, justifyContent: 'center' },
    heroTall: { minHeight: 226 },
    heroCopy: { width: '50%', padding: 16, paddingRight: 0, gap: 5, alignItems: 'flex-start' },
    heroTitle: { fontSize: 25, lineHeight: 31, fontWeight: '700', letterSpacing: -0.5, color: colors.text, marginTop: 6 },
    heroText: { fontSize: 13, lineHeight: 18, color: colors.textSecondary },
    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      height: 36,
      maxWidth: '100%',
      paddingHorizontal: 13,
      marginTop: 8,
      borderRadius: radius.pill,
      backgroundColor: brand.coral,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.35)',
    },
    ctaText: { ...onCoralText, flexShrink: 1, fontSize: 12.5, fontWeight: '600', color: '#FFFFFF' },
    // Teams e Produtos
    pair: { flexDirection: 'row', gap: 10 },
    sceneOuter: { flex: 1 },
    scene: { height: 212 },
    /** Celular grande: os cards usam a altura que sobra. */
    sceneTall: { height: 230 },
    sceneNarrow: { height: 224 },
    sceneCopy: { padding: 14, gap: 3 },
    sceneTitle: { fontSize: 18, lineHeight: 23, fontWeight: '700', letterSpacing: -0.3, color: colors.text, marginTop: 3 },
    sceneText: { fontSize: 12, lineHeight: 16, color: colors.textSecondary },
    sceneArrow: {
      position: 'absolute',
      right: 10,
      bottom: 10,
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: brand.coral,
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.35)',
    },
    // Mensagens, Áudios, Agenda e CRM
    quick: { flexDirection: 'row', gap: 8 },
    quickOuter: { flex: 1 },
    quickTile: { minHeight: touchTarget + 26, alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 4 },
    quickText: { fontSize: 11.5, fontWeight: '500', color: colors.text },
    // Avisos
    flex: { flex: 1, gap: spacing.xs },
    flexOnly: { flex: 1 },
    cardHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    stepTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
    stepTitleDone: { color: colors.textMuted },
    stepText: { fontSize: 13, lineHeight: 18, color: colors.textMuted },
  };
});
