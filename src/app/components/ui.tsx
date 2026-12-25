/**
 * Peças de tela do app (não do teclado), para todas as páginas seguirem o
 * mesmo padrão do manual: cards no surface, botão principal coral, botão
 * secundário neutro, um título por tela e margens de 16 (zona neutra).
 */
import React from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { CoralSheen } from '../../keyboard/components/Glass';
import { Icon } from '../../keyboard/components/Icon';
import type { IconName } from '../../keyboard/components/Icon';
import { coralGlass, makeStyles, onCoralText, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { t } from '../../i18n';
import type { DragScroll } from '../../keyboard/components/Reorder';
import { useAppBack } from '../../navigation/back';
import { BackCircle, glassField, iconCoral, IconTile } from './GlassBits';
import { GlowCard } from './GlowCard';
import { CoralTile } from './HomeArt';
import { ProfilePhoto } from './ProfilePhoto';
import { TAB_BAR_SPACE } from './LiquidTabBar';

/** Raio dos cards. */
const GLASS_RADIUS = 24;

/** Reflexo dos botões coral (o mesmo do teclado). */
export { CoralSheen };

/**
 * Página rolável com a margem padrão. `scrollEnabled={false}` trava a rolagem (enquanto
 * a pessoa arrasta um item para mudar a ordem, a página não pode rolar junto).
 */
export function Page({ children, scrollEnabled = true, scroll }: { children: ReactNode; scrollEnabled?: boolean; scroll?: DragScroll }) {
  const styles = useStyles();
  const body = (
    <ScrollView
      {...(scroll?.props as object)}
      style={styles.page}
      contentContainerStyle={styles.pageContent}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
      // iPhone: o teclado não cobre o campo; dá para rolar até o fim com ele aberto
      automaticallyAdjustKeyboardInsets
      scrollEnabled={scrollEnabled && (scroll?.props.scrollEnabled ?? true)}>
      {children}
    </ScrollView>
  );
  // Arrastar para ordenar dentro da página: a página rola sozinha perto da borda
  return scroll ? (
    <View ref={scroll.boxRef} collapsable={false} style={styles.page}>
      {body}
    </View>
  ) : (
    body
  );
}

/**
 * Título da tela: a peça coral com o ícone da aba, sobrelinha opcional, título e uma linha de
 * apoio. `onBack` põe a seta de voltar na frente (quem usa registra o "voltar" do celular).
 */
export function ScreenTitle({ icon, overline, title, subtitle, onBack }: { icon?: IconName; overline?: string; title: string; subtitle?: string; onBack?: () => void }) {
  const styles = useStyles();
  return (
    <View style={styles.titleRow}>
      {onBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('Voltar')} onPress={onBack} hitSlop={8} style={({ pressed }) => pressed && styles.pressed}>
          <BackCircle />
        </Pressable>
      ) : null}
      {icon ? <CoralTile icon={icon} width={46} height={46} iconSize={24} /> : null}
      <View style={styles.titleBlock}>
        {overline ? (
          <Text style={styles.overline} numberOfLines={1}>
            {overline}
          </Text>
        ) : null}
        <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

/** Cabeçalho de submenu: voltar + título. O "voltar" do celular faz o mesmo. */
export function SubHeader({
  title,
  subtitle,
  person,
  onBack,
}: {
  title: string;
  subtitle?: string;
  /** Tela de uma pessoa: a foto dela (ou as iniciais) ao lado do nome. */
  person?: { photo?: string | null; name: string };
  onBack: () => void;
}) {
  const styles = useStyles();
  useAppBack(onBack);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Voltar')}
      style={({ pressed }) => [styles.subHeader, pressed && styles.pressed]}
      onPress={onBack}
      hitSlop={8}>
      <BackCircle />
      {person ? <ProfilePhoto uri={person.photo ?? undefined} name={person.name} size={52} /> : null}
      <View style={styles.subHeaderInfo}>
        <Text style={styles.subHeaderTitle} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subHeaderSubtitle}>{subtitle}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Card do app: fundo em degradê cinza e borda fina com brilho (GlowCard). */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const styles = useStyles();
  return (
    <GlowCard radius={GLASS_RADIUS} glow={0.8} contentStyle={[styles.card, style]}>
      {children}
    </GlowCard>
  );
}

/** Título de seção dentro de um card. */
export function CardTitle({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.cardTitle}>{children}</Text>;
}

export function CardText({ children }: { children: ReactNode }) {
  const styles = useStyles();
  return <Text style={styles.cardText}>{children}</Text>;
}

interface MenuRowProps {
  icon: IconName;
  /** Pessoa: a foto dela (ou as iniciais) no lugar do ícone. */
  person?: { photo?: string | null; name: string };
  title: string;
  subtitle?: string;
  /** Valor à direita (ex.: "Escuro", "3 de 6"). */
  value?: string;
  onPress: () => void;
  testID?: string;
  iconColor?: string;
}

/** Linha de menu: ícone, título, apoio e seta. Use várias dentro de um MenuGroup. */
export function MenuRow({ icon, person, title, subtitle, value, onPress, testID, iconColor: customIconColor }: MenuRowProps) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.menuRow, pressed && styles.pressed]}>
      {({ pressed }) => {
        const iconFg = pressed ? colors.primary : (customIconColor ?? iconCoral(colors));
        return (
          <>
            {person ? <ProfilePhoto uri={person.photo ?? undefined} name={person.name} size={44} /> : <IconTile name={icon} size={40} color={iconFg} />}
            <View style={styles.menuInfo}>
              <Text style={styles.menuTitle} numberOfLines={1}>
                {title}
              </Text>
              {subtitle ? (
                <Text style={styles.menuSubtitle} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {value ? <Text style={styles.menuValue}>{value}</Text> : null}
            <Icon name="avancar" size={18} color={pressed ? colors.primary : colors.textMuted} />
          </>
        );
      }}
    </Pressable>
  );
}

/** Card com linhas de menu separadas por divisórias. */
export function MenuGroup({ children }: { children: ReactNode }) {
  const styles = useStyles();
  const rows = React.Children.toArray(children).filter(Boolean);
  return (
    <GlowCard radius={GLASS_RADIUS} glow={0.8}>
      {rows.map((row, i) => (
        <React.Fragment key={i}>
          {i > 0 && <View style={styles.menuDivider} />}
          {row}
        </React.Fragment>
      ))}
    </GlowCard>
  );
}

interface ButtonProps {
  label: string;
  onPress: () => void;
  /** primary = coral (ação principal), secondary = neutro, danger = sair/excluir. */
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  testID?: string;
}

export function Button({ label, onPress, variant = 'primary', icon, loading, disabled, testID }: ButtonProps) {
  const colors = useColors();
  const styles = useStyles();
  const fg = variant === 'primary' ? colors.onPrimary : variant === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        variant === 'secondary' && styles.buttonSecondary,
        variant === 'danger' && styles.buttonDanger,
        pressed && variant === 'primary' && styles.buttonPrimaryPressed,
        pressed && variant !== 'primary' && styles.pressed,
        (disabled || loading) && styles.disabled,
      ]}>
      {variant === 'primary' ? <CoralSheen /> : null}
      {loading ? (
        <ActivityIndicator color={fg} />
      ) : (
        <>
          {icon ? <Icon name={icon} size={18} color={variant === 'secondary' ? iconCoral(colors) : fg} /> : null}
          <Text style={[styles.buttonText, { color: fg }, variant === 'primary' && onCoralText]}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Estado vazio: a peça (3D em `art`, ou o ícone num quadrado coral), uma frase e (opcional) a
 * ação para sair dele.
 */
export function EmptyState({
  icon,
  art,
  title,
  text,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  art?: ReactNode;
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useStyles();
  return (
    <GlowCard variant="scene" radius={GLASS_RADIUS} glow={0.8} contentStyle={styles.empty}>
      {art ?? (
        <View style={styles.emptyIcon}>
          <CoralTile icon={icon} width={64} height={64} iconSize={32} />
        </View>
      )}
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyText}>{text}</Text>
      {actionLabel && onAction ? (
        <View style={styles.emptyAction}>
          <Button label={actionLabel} onPress={onAction} icon="adicionar" />
        </View>
      ) : null}
    </GlowCard>
  );
}

/** Selo de status: verde (pronto) ou neutro (pendente). */
export function StatusChip({ done, label }: { done: boolean; label: string }) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <View style={[styles.chip, done ? styles.chipDone : styles.chipPending]}>
      <Icon name={done ? 'check' : 'info'} size={14} color={done ? colors.successText : colors.textMuted} />
      <Text style={[styles.chipText, done && styles.chipTextDone]}>{label}</Text>
    </View>
  );
}

/** Barra de progresso fina (coral). */
export function ProgressBar({ value }: { value: number }) {
  const styles = useStyles();
  const pct = `${Math.round(Math.min(1, Math.max(0, value)) * 100)}%` as const;
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: pct }]} />
    </View>
  );
}

const useStyles = makeStyles(colors => ({
  page: { flex: 1, backgroundColor: colors.bg },
  // Fim da rolagem acima da barra de baixo (ela flutua por cima das telas)
  pageContent: { padding: spacing.lg, paddingBottom: TAB_BAR_SPACE + spacing.lg, gap: spacing.lg },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingTop: spacing.xs },
  titleBlock: { flex: 1, gap: 2 },
  overline: { ...typography.overline, color: colors.primaryText },
  title: { ...typography.h2, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 14, lineHeight: 19, color: colors.textMuted },
  subHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: touchTarget,
    alignSelf: 'flex-start',
  },
  subHeaderInfo: {
    flexShrink: 1,
    gap: 2,
  },
  subHeaderTitle: { ...typography.title, color: colors.text },
  subHeaderSubtitle: { ...typography.body, color: colors.textMuted, fontSize: 13 },
  card: {
    padding: 20,
    gap: spacing.md,
  },
  cardTitle: { ...typography.title, color: colors.text },
  cardText: { fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  menuDivider: { height: 1, backgroundColor: colors.divider, marginLeft: spacing.lg + 40 + spacing.md },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 64,
  },
  menuInfo: { flex: 1 },
  menuTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
  menuSubtitle: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  menuValue: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  pressed: { opacity: 0.7 },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    minHeight: touchTarget + 4,
    // Dois lado a lado em tela estreita: o texto cabe em uma linha
    paddingHorizontal: spacing.md,
    // Vidro: botões em pílula
    borderRadius: colors.glass ? radius.pill : radius.md,
  },
  // Coral sólido (nunca translúcido: o texto branco precisa do coral cheio atrás)
  buttonPrimary: {
    backgroundColor: colors.primary,
    ...coralGlass(colors),
  },
  buttonPrimaryPressed: { backgroundColor: colors.primaryStrong },
  buttonSecondary: glassField(colors),
  buttonDanger: { backgroundColor: colors.dangerBg },
  buttonText: { ...typography.button, flexShrink: 1, textAlign: 'center' },
  disabled: { opacity: 0.5 },
  empty: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
  },
  /** Luz coral embaixo da peça. */
  emptyIcon: {
    marginBottom: spacing.sm,
    borderRadius: 20,
    shadowColor: colors.primary,
    shadowOpacity: colors.scheme === 'dark' ? 0.55 : 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
  },
  emptyTitle: { ...typography.title, color: colors.text, marginTop: spacing.sm, textAlign: 'center' },
  emptyText: { fontSize: 14, lineHeight: 20, color: colors.textMuted, textAlign: 'center', maxWidth: 300 },
  emptyAction: { marginTop: spacing.md, alignSelf: 'stretch' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  chipDone: { backgroundColor: colors.successBg },
  chipPending: { backgroundColor: colors.surfaceAlt },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  chipTextDone: { color: colors.successText },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' },
  progressFill: { height: 6, borderRadius: 3, backgroundColor: colors.primary },
}));
