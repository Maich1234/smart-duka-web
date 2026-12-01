import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { checkoutScope, prepareCheckout, recordCheckout, recordCheckoutStatus } from '@/lib/pendingSubscriptionCheckout';

export type BillingCycle = 'monthly' | 'quarterly' | 'yearly';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'cancelled';
export type AccessState = 'none' | 'trialing' | 'active' | 'grace' | 'locked';
export type PaymentStatus = 'pending' | 'success' | 'failed' | 'cancelled' | 'timeout';

export interface PlanPricing {
  monthlyTotal: number;
  quarterlyTotal: number;
  yearlyTotal: number;
  quarterlySavings: number;
  yearlySavings: number;
}

export interface SubscriptionPlan {
  _id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  billingType: 'per_staff' | 'flat';
  monthlyPrice: number;
  monthlyCharge?: number;
  minUsers?: number;
  unlimitedUsers?: boolean;
  quarterlyDiscountPercent: number;
  yearlyDiscountPercent: number;
  maxStaff: number;
  extraStaffPrice: number;
  trialDays: number;
  currency: string;
  highlights: string[];
  features: string[];
  badge: string;
  priceComparison: string;
  pricing: PlanPricing;
  recommended: boolean;
  /**
   * Per-tier caps on DuQana AI chat. Every field is null on plans that
   * don't cap that dimension, and the whole object is absent on plans with no
   * caps at all — so null means unlimited, not zero.
   *
   * The server enforces these (enforceChatLimits); the client reads them only
   * to warn before someone hits a wall.
   */
  chatLimits?: {
    maxConversations: number | null;
    maxNewConversationsPerDay: number | null;
    maxMessagesPerDay: number | null;
  } | null;
}

export interface PlansResponse {
  success: boolean;
  data: {
    plans: SubscriptionPlan[];
    staffCount: number;
    recommendedPlanSlug: string | null;
    currency: string;
    trialDays: number;
    yearlyOffer: { title: string; perks: string[] };
    launchOffer: { title: string; headline: string; note: string };
    providers: { key: string; label: string; available: boolean }[];
    hasSubscription: boolean;
  };
}

export interface Subscription {
  _id: string;
  shop: string;
  plan: SubscriptionPlan | string | null;
  status: SubscriptionStatus;
  trialStart: string | null;
  trialEnd: string | null;
  billingCycle: BillingCycle;
  currentPeriodEnd: string | null;
  staffCount: number;
  amountPaid: number;
  currency: string;
  paymentProvider: string | null;
  paymentReference: string | null;
  cancelledAt: string | null;
}

export interface SubscriptionAccess {
  state: AccessState;
  daysLeft: number;
  graceDaysLeft: number;
  expiresAt: string | null;
  cancelled: boolean;
}

export interface MySubscriptionResponse {
  success: boolean;
  data: {
    subscription: Subscription | null;
    access: SubscriptionAccess;
    gracePeriodDays: number;
    renewal: {
      planSlug: string;
      billingCycle: BillingCycle;
      /** Plan price alone, before accrued seat changes. */
      basePrice: number;
      /**
       * Net prorated cost of mid-period team changes, settling on this
       * invoice. Seats are postpaid — adding someone mid-cycle no longer
       * demands a full period up front — so the invoice needs to explain
       * where the difference came from.
       */
      seatCharges: number;
      seatAdjustments: {
        label: string;
        amount: number;
        daysBilled: number;
        at: string;
      }[];
      /** basePrice + seatCharges — what will actually be charged. */
      additionalCharge?: number;
  amountDue: number;
      staffCount: number;
      currency: string;
    } | null;
  };
}

export interface PricingPreview {
  planSlug: string;
  planName: string;
  staffCount: number;
  billingCycle: BillingCycle;
  monthlyTotal: number;
  quarterlyTotal: number;
  yearlyTotal: number;
  quarterlySavings: number;
  yearlySavings: number;
  promoDiscount: number;
  promotion?: { title: string; automatic: boolean } | null;
  referralDiscount?: number;
  additionalCharge?: number;
  amountDue: number;
  currency: string;
}

export interface SubscriptionPaymentState {
  provider?: PaymentProvider | 'free';
  paymentId: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  additionalCharge?: number;
  checkoutUrl?: string | null;
  receipt: string | null;
  periodEnd: string | null;
  checkoutReleased?: boolean;
  duplicateOf?: string;
  errorMessage: string | null;
}

export async function getPlans(): Promise<PlansResponse> {
  const res = await api.get('/subscriptions/plans');
  return res.data;
}

export async function getMySubscription(): Promise<MySubscriptionResponse> {
  const res = await api.get('/subscriptions/me');
  return res.data;
}

export async function activateTrial(params?: {
  planSlug?: string;
  billingCycle?: BillingCycle;
}): Promise<{ success: boolean; data: { subscription: Subscription; alreadyActivated: boolean }; message: string }> {
  const res = await api.post('/subscriptions/trial', params ?? {});
  return res.data;
}

export async function previewPricing(params: {
  staffCount?: number;
  billingCycle?: BillingCycle;
  planSlug?: string;
  promoCode?: string;
}): Promise<{ success: boolean; data: PricingPreview }> {
  const res = await api.get('/subscriptions/preview', { params });
  return res.data;
}

export async function validatePromo(code: string, billingCycle: BillingCycle): Promise<{
  success: boolean;
  data: { code: string; title: string; description: string; discountType: 'percentage' | 'fixed'; discountValue: number };
}> {
  const res = await api.post('/subscriptions/promo/validate', { code, billingCycle });
  return res.data;
}

export type PaymentProvider = 'mpesa' | 'card' | 'airtel' | 'bank';

export async function initiateSubscriptionPayment(
  params: { phoneNumber?: string; billingCycle: BillingCycle; planSlug?: string; promoCode?: string; expectedAmount?: number; provider?: 'mpesa' | 'card' | 'airtel' },
  idempotencyKey?: string
): Promise<{
  success: boolean;
  idempotent?: boolean;
  data: {
    paymentId: string;
    receipt?: string | null;
    errorMessage?: string | null;
    checkoutReleased?: boolean;
    status: PaymentStatus;
    provider?: PaymentProvider | 'free';
    amount: number;
    currency: string;
    /** Null until the provider reference is known, or when no provider charge is needed. */
    providerRef: string | null;
    checkoutUrl?: string | null;
  };
  message: string;
}> {
  const scope = checkoutScope(useAuthStore.getState().user);
  const attempt = prepareCheckout(scope, params, idempotencyKey ?? crypto.randomUUID());
  if (attempt.paymentId) {
    const result = await getSubscriptionPaymentStatus(attempt.paymentId);
    return { success: true, data: { ...result.data, provider: result.data.provider ?? attempt.provider, providerRef: null }, message: 'Checking your previous payment.' };
  }
  try {
    const res = await api.post('/subscriptions/pay', attempt.params, { headers: { 'X-Idempotency-Key': attempt.key } });
    recordCheckout(scope, attempt.key, { ...res.data.data, status: res.data.data.checkoutReleased ? 'expired' : res.data.data.status });
    return res.data;
  } catch (err) {
    const status = (err as { response?: { status?: number } }).response?.status;
    if (status && status >= 400 && status < 500 && ![408, 409, 425, 429].includes(status)) {
      // A rejected request did not start a payment; keep ambiguous outcomes.
      recordCheckout(scope, attempt.key, { paymentId: '', status: 'failed' });
    }
    throw err;
  }
}

export async function getSubscriptionPaymentStatus(
  paymentId: string
): Promise<{ success: boolean; data: SubscriptionPaymentState }> {
  const scope = checkoutScope(useAuthStore.getState().user);
  const res = await api.get(`/subscriptions/pay/${paymentId}`);
  recordCheckoutStatus(scope, res.data.data.paymentId, res.data.data.checkoutReleased ? 'expired' : res.data.data.status);
  return res.data;
}

export async function cancelSubscription(): Promise<{ success: boolean; data: { subscription: Subscription }; message: string }> {
  const res = await api.post('/subscriptions/cancel');
  return res.data;
}

/**
 * Re-verifies a specific payment directly against M-PESA — "I definitely
 * paid, check again."
 */
export async function recheckSubscriptionPayment(
  paymentId: string
): Promise<{ success: boolean; data: SubscriptionPaymentState }> {
  const scope = checkoutScope(useAuthStore.getState().user);
  const res = await api.post(`/subscriptions/pay/${paymentId}/recheck`);
  recordCheckoutStatus(scope, res.data.data.paymentId, res.data.data.checkoutReleased ? 'expired' : res.data.data.status);
  return res.data;
}

/**
 * Recovery path for "I paid but I'm still locked out": the owner pastes their
 * M-PESA confirmation SMS. The message is only ever used to pick the right
 * pending payment and supply its receipt — the server always re-verifies
 * against M-PESA itself, so a forged SMS proves nothing.
 *
 * This is the last line of defence when a Safaricom callback never arrives,
 * and now that the mobile app has no purchase surface it exists only here.
 */
export async function reconcileSubscriptionByMessage(
  message: string
): Promise<{ success: boolean; data: SubscriptionPaymentState; message: string }> {
  const scope = checkoutScope(useAuthStore.getState().user);
  const res = await api.post('/subscriptions/reconcile', { message });
  recordCheckoutStatus(scope, res.data.data.paymentId, res.data.data.checkoutReleased ? 'expired' : res.data.data.status);
  return res.data;
}


export async function getUnfinishedSubscriptionCheckout(): Promise<{
  success: boolean;
  data: {
    checkout: { paymentId: string; provider?: PaymentProvider | 'free'; billingCycle?: BillingCycle } | null;
    olderPayment?: { paymentId: string; reference: string; checkoutReleased?: boolean; duplicateOf?: string; errorMessage: string | null } | null;
  };
}> {
  const res = await api.get('/subscriptions/checkout');
  return res.data;
}

export async function getSubscriptionPaymentHistory(before?: string) {
  const res = await api.get<{ data: { next: string | null; items: {
    paymentId: string; reference: string; createdAt: string; amount: number; currency: string;
    purpose: 'subscription' | 'seat_addition'; provider: PaymentProvider | 'free'; status: PaymentStatus | 'review';
  }[] } }>('/subscriptions/history', { params: { before } });
  return res.data.data;
}
