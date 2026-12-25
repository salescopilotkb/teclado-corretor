/**
 * Cobrança das assinaturas: só pelas lojas (App Store no iPhone, Google Play no
 * Android), cada uma cuidando das suas, pelo RevenueCat (react-native-purchases).
 *
 * A conta da loja fica presa à conta KEYCON: o RevenueCat usa o id do Supabase
 * (appUserID). A cada compra, renovação, cancelamento ou vencimento, o RevenueCat
 * avisa o servidor (supabase/functions/revenuecat-webhook), que grava o plano em
 * locker_plans; o app relê o plano na hora (watchPlan).
 *
 * Sem as chaves públicas (src/config/revenuecat.ts): cobrança desligada, a tela
 * mostra os preços de tabela e avisa que as assinaturas ainda não abriram.
 */
import { AppState, Linking, Platform } from 'react-native';
import Purchases from 'react-native-purchases';
import type { CustomerInfo, PurchasesPackage } from 'react-native-purchases';
import { getLanguage, t } from '../i18n';
import { DESKTOP_PANEL } from '../config/panel';
import { REVENUECAT_KEYS } from '../config/revenuecat';
import { supabase } from '../services/supabase';
import { getPlan, openPlans, refreshPlan } from './plan';
import type { PlanId, PlanInfo } from './plan';

/** Os planos que se assinam pela loja (o Enterprise é combinado com o suporte). */
export type PaidPlan = Extract<PlanId, 'basic' | 'plus' | 'pro'>;
export const PAID_PLANS: PaidPlan[] = ['basic', 'plus', 'pro'];
const RANK: Record<PaidPlan, number> = { basic: 1, plus: 2, pro: 3 };

/** De quanto em quanto tempo a loja cobra. */
export type BillingPeriod = 'monthly' | 'annual';
export const BILLING_PERIODS: BillingPeriod[] = ['monthly', 'annual'];

/** Os mesmos códigos nas duas lojas e no RevenueCat (na Google, com o plano básico "monthly" ou "annual"). */
export const PRODUCT_IDS: Record<BillingPeriod, Record<PaidPlan, string>> = {
  monthly: { basic: 'keycon_basic_monthly', plus: 'keycon_plus_monthly', pro: 'keycon_pro_monthly' },
  annual: { basic: 'keycon_basic_annual', plus: 'keycon_plus_annual', pro: 'keycon_pro_annual' },
};
const periodOf = (product: string): BillingPeriod => (BILLING_PERIODS.find(b => Object.values(PRODUCT_IDS[b]).includes(product)) ?? 'monthly');

/**
 * Preço em dólar: o app mostra sempre este, em qualquer país e idioma. O valor na moeda
 * da pessoa só aparece na tela de pagamento da loja (decisão de 2026-12-21).
 * Valores do dono (2026-12-25): anual = 12 meses com 33% de desconto, nos três planos.
 */
export const LIST_PRICES_USD: Record<BillingPeriod, Record<PaidPlan, number>> = {
  monthly: { basic: 14.99, plus: 29.99, pro: 59.99 },
  annual: { basic: 119.99, plus: 239.99, pro: 479.99 },
};
export const ANNUAL_DISCOUNT = 33;

/** Só o Plus mensal tem teste grátis (7 dias). */
export const TRIAL_DAYS = 7;
export const TRIAL_PLAN: PaidPlan = 'plus';

/** A loja deste aparelho. */
export const DEVICE_STORE: 'app_store' | 'play_store' = Platform.OS === 'ios' ? 'app_store' : 'play_store';

export interface StoreOffer {
  plan: PaidPlan;
  period: BillingPeriod;
  /** "$14.99", "R$ 129,90"... como a loja mostra */
  price: string;
  /** Pode começar pelo teste grátis (a loja diz se a pessoa ainda tem direito) */
  trial: boolean;
}

export class BillingError extends Error {}

const apiKey = (): string => (Platform.OS === 'ios' ? REVENUECAT_KEYS.ios : Platform.OS === 'android' ? REVENUECAT_KEYS.android : '');

/** A cobrança está ligada neste aparelho (há a chave da loja dele). */
export const billingEnabled = (): boolean => !!apiKey();

const closed = () =>
  new BillingError(
    DESKTOP_PANEL
      ? t('A assinatura é feita no celular. Abra o app KEYCON e toque em Ajustes › Plano e assinatura.')
      : t('As assinaturas ainda não estão abertas. Tente de novo em breve.'),
  );

// ── Ligar a conta KEYCON ao RevenueCat ──────────────────────────────────────

let configuredFor: string | null = null;

/** Ao entrar na conta: a loja passa a conhecer a pessoa pelo id do KEYCON. */
export async function startBilling(userId: string): Promise<void> {
  if (!billingEnabled() || !userId) return;
  try {
    if (!configuredFor) {
      Purchases.configure({ apiKey: apiKey(), appUserID: userId });
      // Renovou, cancelou ou comprou noutro lugar: o servidor recebe e o app relê
      Purchases.addCustomerInfoUpdateListener(() => {
        refreshPlan().catch(() => {});
      });
    } else if (configuredFor !== userId) {
      await Purchases.logIn(userId);
    }
    configuredFor = userId;
  } catch {
    // Sem a loja (aparelho sem Google Play, por exemplo): a cobrança fica desligada
  }
}

/** Ao sair da conta: a próxima pessoa não herda a assinatura desta. */
export async function stopBilling(): Promise<void> {
  if (!configuredFor) return;
  try {
    await Purchases.logOut();
  } catch {
    // já era anônimo
  }
  configuredFor = null;
}

// ── Planos à venda ──────────────────────────────────────────────────────────

/** O pacote da loja de cada plano (na Google o código vem como "produto:plano-básico"). */
async function packages(): Promise<Array<{ plan: PaidPlan; period: BillingPeriod; pkg: PurchasesPackage }>> {
  const offerings = await Purchases.getOfferings();
  const all = offerings.current?.availablePackages ?? [];
  return BILLING_PERIODS.flatMap(period =>
    PAID_PLANS.flatMap(plan => {
      const pkg = all.find(p => p.product.identifier.split(':')[0] === PRODUCT_IDS[period][plan]);
      return pkg ? [{ plan, period, pkg }] : [];
    }),
  );
}

/** Os planos à venda nesta loja, com o preço dela. null = cobrança desligada ou loja fora do ar. */
export async function loadOffers(): Promise<StoreOffer[] | null> {
  if (!billingEnabled() || !configuredFor) return null;
  try {
    const pkgs = await packages();
    // Teste grátis: na Google a oferta só vem para quem tem direito; na Apple, pergunta
    let iosEligible: Record<string, { status: number }> = {};
    if (Platform.OS === 'ios') {
      const ids = pkgs.map(p => p.pkg.product.identifier);
      iosEligible = ids.length ? await Purchases.checkTrialOrIntroductoryPriceEligibility(ids) : {};
    }
    const offers = pkgs.map<StoreOffer>(({ plan, period, pkg }) => {
      const product = pkg.product;
      const trial =
        Platform.OS === 'ios'
          ? !!product.introPrice && iosEligible[product.identifier]?.status === Purchases.INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE
          : !!product.defaultOption?.freePhase;
      return { plan, period, price: product.priceString, trial };
    });
    return offers.length ? offers : null;
  } catch {
    return null;
  }
}

const dollars = (value: number): string => (getLanguage() === 'en' ? `$${value.toFixed(2)}` : `US$ ${value.toFixed(2).replace('.', ',')}`);

/** "US$ 14,99" / "$14.99": o preço que o app mostra (sempre em dólar), pelo mês ou pelo ano. */
export const listPrice = (plan: PaidPlan, period: BillingPeriod = 'monthly'): string => dollars(LIST_PRICES_USD[period][plan]);

/** Quanto o plano anual dá por mês: "US$ 10,00". */
export const annualPerMonth = (plan: PaidPlan): string => dollars(LIST_PRICES_USD.annual[plan] / 12);

// ── Comprar, restaurar e acompanhar ─────────────────────────────────────────

/** O plano da loja que está valendo agora (o mais alto), com o produto dele. */
function activeStorePlan(info: CustomerInfo): { plan: PaidPlan; period: BillingPeriod; product: string } | null {
  let best: { plan: PaidPlan; period: BillingPeriod; product: string } | null = null;
  for (const plan of PAID_PLANS) {
    const ent = info.entitlements.active[plan];
    if (ent && (!best || RANK[plan] > RANK[best.plan])) {
      const product = ent.productIdentifier.split(':')[0];
      best = { plan, period: periodOf(product), product };
    }
  }
  return best;
}

/** A assinatura de agora é mensal ou anual? null = sem assinatura nesta loja (ou sem a loja). */
export async function currentPeriod(): Promise<BillingPeriod | null> {
  if (!billingEnabled() || !configuredFor) return null;
  try {
    return activeStorePlan(await Purchases.getCustomerInfo())?.period ?? null;
  } catch {
    return null;
  }
}

/**
 * O aviso da loja chega ao servidor pelo RevenueCat em alguns segundos: até lá, pede
 * ao servidor para conferir já (função "billing", ação sync) e relê o plano.
 */
async function syncPlan(expect?: (p: PlanInfo) => boolean): Promise<PlanInfo> {
  for (let i = 0; i < 6; i++) {
    try {
      await supabase.functions.invoke('billing', { body: { action: 'sync' } });
    } catch {
      // sem internet: tenta de novo
    }
    const plan = await refreshPlan();
    if (!expect || expect(plan)) return plan;
    await new Promise(r => setTimeout(r, 1500));
  }
  return refreshPlan();
}

/**
 * Assina (ou muda para) o plano. 'ok' = comprado; 'cancelled' = a pessoa desistiu na
 * loja. Na Google, trocar de plano usa a troca da própria loja: subir vale na hora (e
 * desconta o que sobrou), descer vale na próxima renovação. No mesmo plano, do mensal
 * para o anual vale na hora; do anual para o mensal, na renovação.
 */
export async function purchase(plan: PaidPlan, period: BillingPeriod = 'monthly'): Promise<'ok' | 'cancelled'> {
  if (!billingEnabled() || !configuredFor) throw closed();
  const pkg = (await packages().catch(() => [])).find(p => p.plan === plan && p.period === period)?.pkg;
  if (!pkg) throw new BillingError(t('Este plano ainda não está à venda nesta loja. Tente de novo em breve.'));
  try {
    let change: Parameters<typeof Purchases.purchasePackage>[2] = null;
    if (Platform.OS === 'android') {
      const current = activeStorePlan(await Purchases.getCustomerInfo());
      if (current && (current.plan !== plan || current.period !== period)) {
        const up = RANK[plan] > RANK[current.plan] || (plan === current.plan && period === 'annual');
        change = {
          oldProductIdentifier: current.product,
          replacementMode: up ? Purchases.STORE_REPLACEMENT_MODE.WITH_TIME_PRORATION : Purchases.STORE_REPLACEMENT_MODE.DEFERRED,
        };
      }
    }
    await Purchases.purchasePackage(pkg, null, change);
  } catch (e) {
    if ((e as { userCancelled?: boolean | null })?.userCancelled) return 'cancelled';
    throw new BillingError(t('Não foi possível concluir a assinatura. Tente de novo.'));
  }
  await syncPlan(p => p.plan === plan || p.status === 'trial');
  return 'ok';
}

/** Restaurar compras: a loja confere as assinaturas da conta Apple ou Google deste aparelho. */
export async function restorePurchases(): Promise<'restored' | 'nothing'> {
  if (!billingEnabled() || !configuredFor) throw closed();
  try {
    const info = await Purchases.restorePurchases();
    if (!activeStorePlan(info)) {
      await syncPlan();
      return 'nothing';
    }
  } catch {
    throw new BillingError(t('Não foi possível restaurar agora. Tente de novo.'));
  }
  await syncPlan(p => p.status === 'active' || p.status === 'trial');
  return 'restored';
}

// ── Cupom (código de oferta da Apple / código promocional da Google) ─────────

/** O app na App Store (App Store Connect → Informações do app → ID da Apple). */
const APPLE_APP_ID = '6840694446';

/**
 * "magnético " → "MAGNETICO" (as lojas só aceitam letras e números). Tira o
 * acento antes, senão o corretor que troca por "MAGNÉTICO" viraria "MAGNTICO".
 */
export const normalizeCode = (code: string): string =>
  (typeof code.normalize === 'function' ? code.normalize('NFD') : code)
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^0-9a-z]/gi, '')
    .toUpperCase();

/**
 * Usar um cupom (ex.: MAGNETICO, 30 dias grátis do Pro): a loja abre com o código já
 * preenchido, a pessoa confirma lá e a assinatura renova sozinha depois do período
 * grátis. Quando ela volta ao app, a loja conta a compra ao RevenueCat e o plano é relido.
 * Na tela de planos é usado só no iPhone: na Google, código personalizado de assinatura
 * só vale dentro da compra (PlansScreen abre a compra do Pro e explica o caminho).
 */
export async function redeemCode(code: string): Promise<void> {
  const c = encodeURIComponent(normalizeCode(code));
  const url =
    DEVICE_STORE === 'app_store'
      ? `https://apps.apple.com/redeem?ctx=offercodes&id=${APPLE_APP_ID}&code=${c}`
      : `https://play.google.com/redeem?code=${c}`;
  syncWhenBack();
  await Linking.openURL(url);
}

/** Ao voltar da loja (depois de sair do app), confere a compra feita fora dele. */
function syncWhenBack() {
  let left = false;
  const sub = AppState.addEventListener('change', state => {
    if (state === 'background') left = true;
    if (state !== 'active' || !left) return;
    sub.remove();
    (async () => {
      try {
        if (billingEnabled() && configuredFor) {
          // Na Google, o resgate na Play Store não passa pelo app: envia ao RevenueCat
          if (Platform.OS === 'android') await Purchases.syncPurchases();
          else await Purchases.getCustomerInfo();
        }
      } catch {
        // sem a loja agora: o plano é relido mesmo assim
      }
      await syncPlan();
    })().catch(() => {});
  });
}

/** Gerenciar a assinatura: a página de assinaturas da loja onde ela foi feita. */
export function openManageSubscription(): Promise<void> {
  const store = getPlan().store === 'manual' ? DEVICE_STORE : getPlan().store;
  const url =
    store === 'app_store'
      ? 'https://apps.apple.com/account/subscriptions'
      : `https://play.google.com/store/account/subscriptions?package=com.keycon.app`;
  return Linking.openURL(url);
}

/**
 * Troca de Android para iPhone: o servidor cancela a RENOVAÇÃO na Google Play (o plano
 * vale até o fim do período já pago, sem cobrança dupla). Depois dessa data, a pessoa
 * assina pela App Store. Devolve até quando o plano vale.
 */
export async function moveFromGoogle(): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke<{ until?: string | null }>('billing', { body: { action: 'cancel_google' } });
  if (error) throw new BillingError(t('Não foi possível cancelar a renovação na Google Play agora. Tente de novo.'));
  await syncPlan();
  return data?.until ?? null;
}

/** A assinatura é de outra loja (assinou no iPhone e está no Android, ou o contrário). */
export function managedElsewhere(): boolean {
  const plan = getPlan();
  return plan.store !== 'manual' && plan.store !== DEVICE_STORE && (plan.status === 'active' || plan.status === 'trial');
}

export { openPlans };
