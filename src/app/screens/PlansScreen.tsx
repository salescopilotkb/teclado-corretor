/**
 * Planos e assinatura: o plano atual, os três planos (Basic, Plus, Pro) com o
 * que cada um inclui, o teste grátis de 7 dias do Plus, Restaurar compras,
 * Gerenciar assinatura, o aviso de renovação automática e os Termos e a
 * Privacidade (as lojas exigem tudo isso na tela de compra).
 *
 * A compra é sempre pela loja do aparelho (src/plans/billing.ts).
 */
import React, { useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { getLanguage, t } from '../../i18n';
import { glassBorder, makeStyles, radius, spacing, touchTarget, typography, useColors } from '../../keyboard/theme';
import { Icon } from '../../keyboard/components/Icon';
import { lockerPlanName } from '../../files/limits';
import { PRIVACY, TERMS } from '../../legal/legal';
import {
  annualPerMonth,
  ANNUAL_DISCOUNT,
  BILLING_PERIODS,
  BillingError,
  currentPeriod,
  DEVICE_STORE,
  listPrice,
  loadOffers,
  managedElsewhere,
  moveFromGoogle,
  normalizeCode,
  openManageSubscription,
  PAID_PLANS,
  purchase,
  redeemCode,
  restorePurchases,
  TRIAL_DAYS,
  TRIAL_PLAN,
} from '../../plans/billing';
import type { BillingPeriod, PaidPlan, StoreOffer } from '../../plans/billing';
import { refreshPlan } from '../../plans/plan';
import type { PlanInfo } from '../../plans/plan';
import { usePlan } from '../../plans/usePlan';
import { Button, Card, CardText, CardTitle, Page, SubHeader } from '../components/ui';
import { LegalScreen } from './ProfileSettingsScreen';

/** O que cada plano inclui (o mesmo de supabase/plans.sql). */
const FEATURES: Record<PaidPlan, { storage: string; items: string[] }> = {
  // Decisão do dono (2026-12-25): Basic é individual; a equipe começa no Plus
  basic: {
    storage: '100 GB',
    items: [
      'Acesso completo ao teclado',
      'Produtos, atalhos e arquivos sem limite',
      'Agenda e Clientes (CRM)',
      'Locker também no computador',
      'Plano individual, para 1 pessoa',
    ],
  },
  plus: {
    storage: '500 GB',
    items: [
      'Tudo do Basic',
      '1 conta principal + 2 pessoas na equipe',
      'Produtos e Locker sincronizados com a equipe',
      'Você escolhe quais atalhos, agenda e clientes a equipe vê',
      'Pastas inteiras por link',
      'Arquivos sem internet no computador',
    ],
  },
  pro: {
    storage: '1 TB',
    items: ['Tudo do Plus', '1 conta principal + 5 pessoas na equipe', 'Suporte prioritário'],
  },
};

/** "26/10/2026" (ou "10/26/2026" em inglês). */
function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return getLanguage() === 'en' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
}

export function PlansScreen({ onBack }: { onBack: () => void }) {
  const styles = useStyles();
  const plan = usePlan();
  const [offers, setOffers] = useState<StoreOffer[] | null>(null);
  const [busy, setBusy] = useState<PaidPlan | 'restore' | null>(null);
  const [period, setPeriod] = useState<BillingPeriod>('monthly');
  /** De quanto em quanto tempo a assinatura de agora é cobrada (null = não se sabe). */
  const [paid, setPaid] = useState<BillingPeriod | null>(null);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  useEffect(() => {
    refreshPlan().catch(() => {});
    loadOffers()
      .then(setOffers)
      .catch(() => setOffers(null));
    // Quem já paga por ano abre a tela no anual
    currentPeriod()
      .then(p => {
        setPaid(p);
        if (p) setPeriod(p);
      })
      .catch(() => {});
  }, []);

  if (legal) return <LegalScreen doc={legal === 'terms' ? TERMS : PRIVACY} onBack={() => setLegal(null)} />;

  const elsewhere = managedElsewhere();
  const offerOf = (p: PaidPlan) => offers?.find(o => o.plan === p && o.period === period);
  // Teste grátis: a loja diz quem ainda tem direito; sem a loja, só quem nunca assinou
  const trialFor = (p: PaidPlan) => p === TRIAL_PLAN && period === 'monthly' && (offerOf(p)?.trial ?? plan.status === 'free');

  const buy = async (p: PaidPlan, every: BillingPeriod = period) => {
    setBusy(p);
    try {
      const result = await purchase(p, every);
      if (result === 'ok') {
        setPaid(await currentPeriod());
        await refreshPlan();
        Alert.alert(t('Pronto!'), t('Seu plano {plan} já está valendo no app, no teclado e no Locker.', { plan: lockerPlanName(p) }));
      }
    } catch (e) {
      Alert.alert(t('Atenção'), e instanceof BillingError ? e.message : t('Não foi possível concluir a assinatura. Tente de novo.'));
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('restore');
    try {
      const result = await restorePurchases();
      Alert.alert(
        result === 'restored' ? t('Compras restauradas') : t('Nenhuma assinatura encontrada'),
        result === 'restored'
          ? t('Sua assinatura voltou a valer neste aparelho.')
          : t('Não achamos assinatura ativa na conta da loja deste aparelho.'),
      );
    } catch (e) {
      Alert.alert(t('Atenção'), e instanceof BillingError ? e.message : t('Não foi possível restaurar agora. Tente de novo.'));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Page>
      <SubHeader title={t('Planos e assinatura')} onBack={onBack} />

      <CurrentPlan plan={plan} />

      {elsewhere ? (
        <OtherStore plan={plan} busy={busy !== null} onBusy={v => setBusy(v ? 'restore' : null)} />
      ) : null}

      <PeriodTabs value={period} onChange={setPeriod} />

      {PAID_PLANS.map(p => {
        const mine = plan.plan === p && (plan.status === 'active' || plan.status === 'trial');
        // O mesmo plano, mas cobrado de outro jeito (mensal ou anual): dá para trocar
        const current = mine && (!paid || paid === period);
        const trial = trialFor(p);
        // Sempre em dólar: o valor na moeda da pessoa aparece só no pagamento da loja
        const price = listPrice(p, period);
        return (
          <PlanCard
            key={p}
            plan={p}
            price={price}
            period={period}
            current={current}
            trial={trial}
            disabled={elsewhere || (busy !== null && busy !== p)}
            loading={busy === p}
            label={
              current
                ? t('Seu plano atual')
                : mine
                  ? period === 'annual'
                    ? t('Mudar para o anual')
                    : t('Mudar para o mensal')
                : trial
                  ? t('Começar {days} dias grátis', { days: TRIAL_DAYS })
                  : plan.status === 'active' || plan.status === 'trial'
                    ? t('Mudar para o {plan}', { plan: lockerPlanName(p) })
                    : t('Assinar o {plan}', { plan: lockerPlanName(p) })
            }
            onPress={() => buy(p)}
          />
        );
      })}

      <Text style={styles.currency}>{t('Preços em dólar (US$). Na hora do pagamento, a loja mostra o valor na sua moeda.')}</Text>

      {elsewhere ? null : <Coupon disabled={busy !== null || plan.plan === 'pro'} onPlay={() => buy('pro', 'monthly')} />}

      <View style={styles.links}>
        <Button
          label={t('Restaurar compras')}
          variant="secondary"
          loading={busy === 'restore'}
          disabled={busy !== null && busy !== 'restore'}
          onPress={restore}
        />
        <Button
          label={t('Gerenciar assinatura')}
          variant="secondary"
          icon="configuracoes"
          onPress={() => openManageSubscription().catch(() => Alert.alert(t('Erro'), t('Não foi possível abrir a loja.')))}
        />
      </View>

      <Text style={styles.disclosure}>
        {DEVICE_STORE === 'app_store'
          ? t(
              'A assinatura é mensal ou anual, como você escolher, e renova sozinha pelo mesmo preço até você cancelar. O pagamento é cobrado na sua conta Apple ao confirmar a compra. Para não ser cobrado no próximo período, cancele até 24 horas antes da renovação, em Ajustes › seu nome › Assinaturas. No teste grátis de {days} dias do Plus mensal, a cobrança começa no fim do teste, a menos que você cancele antes.',
              { days: TRIAL_DAYS },
            )
          : t(
              'A assinatura é mensal ou anual, como você escolher, e renova sozinha pelo mesmo preço até você cancelar. O pagamento é cobrado na sua conta Google ao confirmar a compra. Para não ser cobrado no próximo período, cancele antes da renovação, na Google Play › Pagamentos e assinaturas. No teste grátis de {days} dias do Plus mensal, a cobrança começa no fim do teste, a menos que você cancele antes.',
              { days: TRIAL_DAYS },
            )}
      </Text>

      <View style={styles.legalRow}>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => setLegal('terms')}>
          <Text style={styles.legalLink}>{t('Termos de Uso')}</Text>
        </Pressable>
        <Text style={styles.legalDot}>·</Text>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => setLegal('privacy')}>
          <Text style={styles.legalLink}>{t('Política de Privacidade')}</Text>
        </Pressable>
      </View>
    </Page>
  );
}

/**
 * Assinatura de outra loja (trocou de celular). O plano vale aqui também. Para passar
 * para a loja deste aparelho sem pagar duas vezes:
 *  - Google Play → iPhone: o servidor cancela a renovação na Google; ao vencer, assina aqui;
 *  - App Store → Android: a Apple não deixa cancelar por fora; a pessoa cancela no
 *    iPhone e, ao vencer, assina aqui.
 */
function OtherStore({ plan, busy, onBusy }: { plan: PlanInfo; busy: boolean; onBusy: (v: boolean) => void }) {
  const until = plan.expiresAt ? formatDate(plan.expiresAt) : null;
  const moveToApple = () =>
    Alert.alert(
      t('Passar para a App Store'),
      until
        ? t('Vamos cancelar a renovação na Google Play. Seu plano continua valendo até {date}; a partir daí, você assina aqui pelo iPhone.', { date: until })
        : t('Vamos cancelar a renovação na Google Play. Seu plano continua valendo até o fim do período pago; depois, você assina aqui pelo iPhone.'),
      [
        { text: t('Cancelar'), style: 'cancel' },
        {
          text: t('Confirmar'),
          onPress: async () => {
            onBusy(true);
            try {
              const end = await moveFromGoogle();
              Alert.alert(
                t('Pronto!'),
                end
                  ? t('A renovação na Google Play foi cancelada. Seu plano vale até {date}; depois, assine aqui.', { date: formatDate(end) })
                  : t('A renovação na Google Play foi cancelada. Quando o plano vencer, assine aqui.'),
              );
            } catch (e) {
              Alert.alert(t('Atenção'), e instanceof BillingError ? e.message : t('Não foi possível concluir. Tente de novo.'));
            } finally {
              onBusy(false);
            }
          },
        },
      ],
    );

  if (plan.store === 'play_store' && DEVICE_STORE === 'app_store') {
    return (
      <Card>
        <CardTitle>{t('Sua assinatura é da Google Play')}</CardTitle>
        <CardText>
          {plan.willRenew
            ? t('Ela vale aqui também. Para passar a pagar pela App Store, cancelamos a renovação na Google e você assina aqui quando ela vencer, sem pagar duas vezes.')
            : until
              ? t('A renovação na Google Play já foi cancelada. Seu plano vale até {date}; depois, assine aqui pelo iPhone.', { date: until })
              : t('A renovação na Google Play já foi cancelada. Quando o plano vencer, assine aqui pelo iPhone.')}
        </CardText>
        {plan.willRenew ? <Button label={t('Passar para a App Store')} variant="secondary" disabled={busy} onPress={moveToApple} /> : null}
      </Card>
    );
  }
  if (plan.store === 'app_store' && DEVICE_STORE === 'play_store') {
    return (
      <Card>
        <CardTitle>{t('Sua assinatura é da App Store')}</CardTitle>
        <CardText>
          {plan.willRenew
            ? t('Ela vale aqui também. Para passar a pagar pela Google Play, cancele a assinatura no iPhone (Ajustes › seu nome › Assinaturas): ela continua valendo até o fim do período pago e, depois, você assina aqui.')
            : until
              ? t('A assinatura da App Store foi cancelada e vale até {date}; depois, assine aqui pela Google Play.', { date: until })
              : t('A assinatura da App Store foi cancelada. Quando ela vencer, assine aqui pela Google Play.')}
        </CardText>
      </Card>
    );
  }
  return null;
}

/** O plano de agora e o que acontece com ele (renova, teste, vencida). */
function CurrentPlan({ plan }: { plan: PlanInfo }) {
  // Servidor ainda sem os planos (plans.sql): não há plano para mostrar
  if (plan.status === 'open') return null;
  const name = lockerPlanName(plan.plan);
  let text: string;
  if (plan.status === 'trial' && plan.expiresAt) {
    // O teste de 7 dias do Plus ou o mês grátis de um cupom (ex.: Pro)
    text = t('Período grátis do {plan} até {date}. Depois, a assinatura começa sozinha, a menos que você cancele.', {
      plan: name,
      date: formatDate(plan.expiresAt),
    });
  } else if (plan.status === 'active' && plan.expiresAt) {
    text = plan.willRenew
      ? t('Renova em {date}.', { date: formatDate(plan.expiresAt) })
      : t('Cancelada: vale até {date}. Depois, a conta volta ao plano grátis.', { date: formatDate(plan.expiresAt) });
  } else if (plan.status === 'active') {
    text = t('Plano ativo.');
  } else if (plan.status === 'expired' && plan.graceUntil) {
    text = t('Sua assinatura venceu. Seus arquivos ficam guardados até {date}: assine de novo para não perder nada.', {
      date: formatDate(plan.graceUntil),
    });
  } else {
    text = t(
      'Plano grátis: 1 pasta com 3 produtos, 1 pasta com 3 arquivos e 1 atalho de cada tipo. Sem Agenda, Clientes e Locker no computador.',
    );
  }
  return (
    <Card>
      <CardTitle>
        {t('Seu plano: {plan}', {
          plan: plan.status === 'expired' ? lockerPlanName('free') : name,
        })}
      </CardTitle>
      <CardText>{text}</CardText>
    </Card>
  );
}

/**
 * Cupom (ex.: MAGNETICO, 30 dias grátis do Pro para os alunos do curso). A pessoa
 * confirma na loja, com o cartão da conta Apple ou Google, e a assinatura renova
 * sozinha depois do período grátis.
 * - iPhone: a App Store abre com o código já preenchido.
 * - Android: a Google só aceita código personalizado de assinatura dentro da compra
 *   (folha da Google Play → seta da forma de pagamento → Resgatar código), então o
 *   botão explica o caminho e abre a compra do Pro.
 */
function Coupon({ disabled, onPlay }: { disabled: boolean; onPlay: () => void }) {
  const styles = useStyles();
  const colors = useColors();
  const [code, setCode] = useState('');
  const apple = DEVICE_STORE === 'app_store';
  const use = () => {
    if (!apple) {
      Alert.alert(
        t('Como usar o cupom'),
        t('A Google Play vai abrir a assinatura do Pro. Toque na seta ao lado da forma de pagamento, depois em Resgatar código, e digite o cupom.'),
        [
          { text: t('Cancelar'), style: 'cancel' },
          { text: t('Continuar'), onPress: onPlay },
        ],
      );
      return;
    }
    if (!normalizeCode(code)) {
      Alert.alert(t('Atenção'), t('Digite o código do cupom.'));
      return;
    }
    redeemCode(code).catch(() => Alert.alert(t('Erro'), t('Não foi possível abrir a loja.')));
  };
  if (!apple) {
    return (
      <Card>
        <CardTitle>{t('Tem um cupom?')}</CardTitle>
        <CardText>
          {t('No Android, o cupom é digitado na tela de pagamento da Google Play. Depois do período grátis, a assinatura renova sozinha, a menos que você cancele.')}
        </CardText>
        <Button testID="coupon-use" label={t('Usar cupom')} variant="secondary" disabled={disabled} onPress={use} />
      </Card>
    );
  }
  return (
    <Card>
      <CardTitle>{t('Tem um cupom?')}</CardTitle>
      <CardText>
        {t('A App Store abre com o cupom para você confirmar. Depois do período grátis, a assinatura renova sozinha, a menos que você cancele.')}
      </CardText>
      <TextInput
        testID="coupon-code"
        style={styles.input}
        value={code}
        onChangeText={v => setCode(v.toUpperCase())}
        placeholder={t('Código do cupom')}
        placeholderTextColor={colors.textMuted}
        autoCapitalize="characters"
        autoCorrect={false}
        returnKeyType="done"
        onSubmitEditing={use}
      />
      <Button testID="coupon-use" label={t('Usar cupom')} variant="secondary" disabled={disabled} onPress={use} />
    </Card>
  );
}

/** Mensal ou anual (com o desconto), acima dos três planos. */
function PeriodTabs({ value, onChange }: { value: BillingPeriod; onChange: (period: BillingPeriod) => void }) {
  const styles = useStyles();
  return (
    <View style={styles.periods} accessibilityRole="tablist">
      {BILLING_PERIODS.map(p => {
        const on = p === value;
        return (
          <Pressable
            key={p}
            testID={`period-${p}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            style={[styles.period, on && styles.periodOn]}
            onPress={() => onChange(p)}>
            <Text style={[styles.periodText, on && styles.periodTextOn]}>{p === 'annual' ? t('Anual') : t('Mensal')}</Text>
            {p === 'annual' ? (
              <View style={styles.off}>
                <Text style={styles.offText}>{`-${ANNUAL_DISCOUNT}%`}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

function PlanCard({
  plan,
  price,
  period,
  current,
  trial,
  label,
  disabled,
  loading,
  onPress,
}: {
  plan: PaidPlan;
  price: string;
  period: BillingPeriod;
  current: boolean;
  trial: boolean;
  label: string;
  disabled: boolean;
  loading: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const colors = useColors();
  const features = FEATURES[plan];
  return (
    <Card style={current ? styles.cardCurrent : undefined}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <Text style={styles.name}>{lockerPlanName(plan)}</Text>
          <Text style={styles.storage}>{t('{size} no Locker', { size: features.storage })}</Text>
        </View>
        <View style={styles.priceBox}>
          <Text style={styles.price}>{price}</Text>
          <Text style={styles.per}>{period === 'annual' ? t('por ano') : t('por mês')}</Text>
          {period === 'annual' ? <Text style={styles.per}>{t('dá {price} por mês', { price: annualPerMonth(plan) })}</Text> : null}
        </View>
      </View>
      {trial ? (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{t('{days} dias grátis para experimentar', { days: TRIAL_DAYS })}</Text>
        </View>
      ) : null}
      <View style={styles.list}>
        {features.items.map(item => (
          <View key={item} style={styles.item}>
            <Icon name="check" size={16} color={colors.primaryText} />
            <Text style={styles.itemText}>{t(item)}</Text>
          </View>
        ))}
      </View>
      <Button
        testID={`plan-${plan}`}
        label={label}
        variant={current ? 'secondary' : 'primary'}
        disabled={current || disabled}
        loading={loading}
        onPress={onPress}
      />
    </Card>
  );
}

const useStyles = makeStyles(colors => ({
  flex: { flex: 1 },
  periods: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    marginBottom: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceAlt,
    ...glassBorder(colors),
  },
  period: { flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: 'transparent' },
  periodOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  periodText: { ...typography.label, color: colors.textMuted },
  periodTextOn: { color: colors.primaryText },
  off: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2 },
  offText: { ...typography.caption, color: colors.onPrimary, fontWeight: '700' },
  cardCurrent: { borderWidth: 2, borderColor: colors.primary },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  name: { ...typography.h2, color: colors.text },
  storage: { ...typography.label, color: colors.textMuted, marginTop: 2 },
  priceBox: { alignItems: 'flex-end' },
  price: { ...typography.title, color: colors.text },
  per: { ...typography.caption, color: colors.textMuted },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.primarySoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    marginTop: spacing.sm,
  },
  badgeText: { ...typography.caption, color: colors.primaryText },
  list: { gap: spacing.sm, marginVertical: spacing.md },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  itemText: { ...typography.body, color: colors.text, flex: 1 },
  links: { gap: spacing.sm, marginTop: spacing.sm },
  currency: { ...typography.caption, color: colors.textMuted, textAlign: 'center', marginBottom: spacing.md },
  input: {
    backgroundColor: colors.surfaceAlt,
    color: colors.text,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    minHeight: touchTarget,
    fontSize: 15,
    letterSpacing: 1,
    marginVertical: spacing.sm,
  },
  disclosure: {
    ...typography.caption,
    color: colors.textMuted,
    lineHeight: 18,
    marginTop: spacing.lg,
  },
  legalRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing.sm,
    marginVertical: spacing.lg,
  },
  legalLink: {
    ...typography.label,
    color: colors.primaryText,
    textDecorationLine: 'underline',
  },
  legalDot: { color: colors.textMuted },
}));
