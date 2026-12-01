'use client';

import { useEffect, useRef, useState } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Sparkles, ShieldCheck, AlertCircle, Lock, Clock, Users, CreditCard, RefreshCw, Check } from 'lucide-react';
import { format } from 'date-fns';
import { useSubscription, useInvalidateSubscription } from '@/hooks/useSubscription';
import {
  activateTrial,
  cancelSubscription,
  getPlans,
  initiateSubscriptionPayment,
  previewPricing,
  validatePromo,
  type AccessState,
  type BillingCycle,
  type SubscriptionPlan,
} from '@/services/subscription';
import { useAuthStore } from '@/store/authStore';
import SubscriptionPayModal from '@/components/subscription/SubscriptionPayModal';
import SubscriptionPaymentHistory from '@/components/subscription/SubscriptionPaymentHistory';
import PendingCheckoutNotice from '@/components/subscription/PendingCheckoutNotice';
import { usePendingSubscriptionCheckout } from '@/hooks/usePendingSubscriptionCheckout';
import { readCheckout, type CheckoutProvider } from '@/lib/pendingSubscriptionCheckout';
import PlanCards from '@/components/subscription/PlanCards';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Spinner from '@/components/ui/Spinner';

const STATE_META: Record<AccessState, { label: string; fg: string; bg: string; icon: typeof Gift }> = {
  none: { label: 'Not activated', fg: '#64748B', bg: '#F1F5F9', icon: Gift },
  trialing: { label: 'Free trial', fg: '#115E59', bg: '#E6F4F2', icon: Sparkles },
  active: { label: 'Active', fg: '#15803D', bg: '#E6F4EA', icon: ShieldCheck },
  grace: { label: 'Payment due', fg: '#92400E', bg: '#FEF3C7', icon: AlertCircle },
  locked: { label: 'Paused', fg: '#DC2626', bg: '#FEE2E2', icon: Lock },
};

const fmt = (amount: number, currency: string) => `${currency} ${amount.toLocaleString()}`;

function InfoRow({ icon: Icon, label, value }: { icon: typeof Gift; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 mb-2.5">
      <Icon className="w-4 h-4 text-gray-400 shrink-0" />
      <span className="flex-1 text-sm text-gray-500">{label}</span>
      <span className="text-sm font-semibold" style={{ color: '#0F172A' }}>{value}</span>
    </div>
  );
}

export default function SubscriptionPage() {
  const user = useAuthStore((s) => s.user);
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { subscription, access, renewal, isLoading, refetch } = useSubscription();
  const invalidate = useInvalidateSubscription();
  const { scope: checkoutOwner, pending: pendingCheckout, error: checkoutError } = usePendingSubscriptionCheckout();
  const freeActivationRef = useRef(false);
  const [payOpen, setPayOpen] = useState<CheckoutProvider | null>(null);
  const [showPlanPicker, setShowPlanPicker] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [selectedCycle, setSelectedCycle] = useState<BillingCycle | null>(null);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const [working, setWorking] = useState(false);
  const [activating, setActivating] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState<{ code: string; title: string; discountType: 'percentage' | 'fixed'; discountValue: number } | null>(null);
  const [promoError, setPromoError] = useState<string | null>(null);
  const [promoChecking, setPromoChecking] = useState(false);

  const openCheckout = (provider: CheckoutProvider) => {
    try { setPayOpen(readCheckout(checkoutOwner)?.provider ?? provider); }
    catch { setToast({ type: 'error', message: 'Please check your previous payment with support before paying again.' }); }
  };
  useEffect(() => {
    if (payOpen && pendingCheckout && payOpen !== pendingCheckout.provider) setPayOpen(pendingCheckout.provider);
  }, [payOpen, pendingCheckout]);

  const plan = (subscription?.plan ?? null) as SubscriptionPlan | null;
  const state = access?.state ?? 'none';

  // Default the picker to whatever the shop is on today, then let the owner
  // change it. The web app is the only place a plan can be switched at all now
  // that the mobile app carries no purchase surface.
  useEffect(() => {
    if (renewal && selectedSlug === null) setSelectedSlug(renewal.planSlug);
    if (renewal && selectedCycle === null) setSelectedCycle(renewal.billingCycle);
  }, [renewal, selectedSlug, selectedCycle]);

  const { data: plansData, isError: methodsError, isFetching: methodsLoading, refetch: retryMethods } = useQuery({
    queryKey: ['subscriptionPlans'],
    queryFn: getPlans,
    staleTime: 60_000,
  });

  useEffect(() => {
    const selected = plansData?.data.plans.find(plan => plan.slug === selectedSlug);
    if (selected && !selected.unlimitedUsers && plansData!.data.staffCount > selected.maxStaff) {
      setSelectedSlug(plansData!.data.recommendedPlanSlug);
    }
  }, [plansData, selectedSlug]);

  const checkoutMethods = [
    { id: 'mpesa', label: 'Pay with M-Pesa' },
    { id: 'card', label: 'Pay with card' },
    { id: 'airtel', label: 'Pay with Airtel Money' },
  ] as const;
  const availableMethods = checkoutMethods.filter(({ id }) => plansData?.data.providers.some(p => p.key === id && p.available));
  const mpesaUnavailable = plansData?.data.providers.find((p) => p.key === 'mpesa')?.available === false;

  const effectiveSlug = selectedSlug ?? renewal?.planSlug ?? plansData?.data.recommendedPlanSlug ?? null;
  const effectiveCycle = selectedCycle ?? renewal?.billingCycle ?? 'monthly';
  // A promo code re-prices the same plan/cycle, so it needs a fresh preview
  // too — not just plan/cycle switches.
  const isStartingPaidPlan = state === 'none' && showPlanPicker;
  const needsPreview = !!effectiveSlug && (!!renewal || isStartingPaidPlan);

  const { data: pricePreview, isPending: previewPending, isFetching: refreshingPrice, isError: previewFailed, refetch: retryPricing } = useQuery({
    queryKey: ['pricingPreview', effectiveSlug, effectiveCycle, promo?.code ?? null],
    queryFn: () => previewPricing({ planSlug: effectiveSlug ?? undefined, billingCycle: effectiveCycle, promoCode: promo?.code }),
    enabled: needsPreview && !!effectiveSlug,
    staleTime: 30_000,
    retry: false,
  });

  // Never trust a client-side total: the amount charged is always the
  // server's, whether that's the standing renewal or a fresh preview.
  // Preview prices the plan; accrued mid-period team changes still settle
  // on this invoice, including when switching to a different tier.
  const pricingUnavailable = needsPreview && (previewPending || previewFailed || !pricePreview);
  const seatCharges = renewal?.seatCharges ?? 0;
  const payAmount = needsPreview
    ? (pricePreview?.data.amountDue ?? 0) + seatCharges
    : renewal?.amountDue ?? 0;
  const payCurrency = (needsPreview ? pricePreview?.data.currency : renewal?.currency) ?? 'KES';
  const promoDiscount = pricePreview?.data.promoDiscount ?? 0;
  const promotionTitle = pricePreview?.data.promotion?.title ?? promo?.title;
  const referralDiscount = pricePreview?.data.referralDiscount ?? 0;
  // Only meaningful once a live server preview backs it up (switching plans,
  // or a promo applied) — the plain-renewal amount already reflects any
  // banked referral credit on its own and never needs this shortcut.
  const isFreeActivation = needsPreview && !pricingUnavailable && !!pricePreview && payAmount <= 0;
  useEffect(() => {
    if (searchParams.get('payment') === 'return' && pendingCheckout?.provider === 'card') {
      setPayOpen('card');
      router.replace('/owner/subscription');
      return;
    }
    if (searchParams.get('pay') !== '1' || !renewal || pricingUnavailable || !plansData || mpesaUnavailable) return;
    if (!isFreeActivation && !checkoutError) setPayOpen(pendingCheckout?.provider ?? 'mpesa');
    router.replace('/owner/subscription');
  }, [searchParams, renewal, pricingUnavailable, plansData, mpesaUnavailable, isFreeActivation, checkoutError, pendingCheckout, router]);

  const meta = STATE_META[state];
  const StateIcon = meta.icon;

  // Skips the M-Pesa modal entirely for a promo/referral discount
  // that already covers the invoice in full — there's nothing to pay, so
  // asking for a phone number or opening a card popup would be pointless.
  // The server independently recomputes and enforces amountDue <= 0 itself;
  // `isFreeActivation` only decides which button to render.
  const activateFree = async () => {
    if (freeActivationRef.current || working) return;
    if (pendingCheckout || checkoutError) { openCheckout('mpesa'); return; }
    freeActivationRef.current = true;
    setActivating(true);
    try {
      const res = await initiateSubscriptionPayment(
        { billingCycle: effectiveCycle, planSlug: effectiveSlug ?? undefined, promoCode: promo?.code, expectedAmount: payAmount },
        crypto.randomUUID()
      );
      if (res.data.status === 'success') {
        showToast('success', res.message || 'Subscription activated for free.');
        setPayOpen(null);
        setShowPlanPicker(false);
        removePromo();
        invalidate();
        refetch();
      } else {
        // A prior unfinished payment takes precedence over a new activation.
        // Its canonical provider/ID were retained by the checkout service.
        setPayOpen(res.data.provider === 'free' || !res.data.provider ? 'mpesa' : res.data.provider);
        invalidate();
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      showToast('error', e.response?.data?.message ?? 'Could not activate the subscription. Try again.');
    } finally {
      freeActivationRef.current = false;
      setActivating(false);
    }
  };

  const applyPromo = async () => {
    const code = promoInput.trim().toUpperCase();
    if (!code || promoChecking) return;
    setPromoChecking(true);
    setPromoError(null);
    try {
      const res = await validatePromo(code, effectiveCycle);
      setPromo(res.data);
      setPromoInput('');
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setPromoError(e.response?.data?.message ?? 'That promo code is invalid or has expired.');
    } finally {
      setPromoChecking(false);
    }
  };
  const removePromo = () => {
    setPromo(null);
    setPromoError(null);
  };

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  };

  const startTrial = async () => {
    if (working) return;
    setWorking(true);
    try {
      const res = await activateTrial();
      showToast('success', res.message);
      invalidate();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      showToast('error', e.response?.data?.message ?? 'Could not activate the trial. Try again.');
    } finally {
      setWorking(false);
    }
  };

  const doCancel = async () => {
    setWorking(true);
    try {
      const res = await cancelSubscription();
      showToast('success', res.message);
      invalidate();
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      showToast('error', e.response?.data?.message ?? 'Could not cancel. Try again.');
    } finally {
      setWorking(false);
      setConfirmCancelOpen(false);
    }
  };

  if (isLoading && !subscription) {
    return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  }

  const expiresAt = access?.expiresAt ? format(new Date(access.expiresAt), 'MMM d, yyyy') : null;
  const canPay = !!renewal && (state === 'trialing' || state === 'grace' || state === 'locked' || state === 'active');

  const showCheckout = canPay || isStartingPaidPlan;
  const checkoutPlan = plansData?.data.plans.find(({ slug }) => slug === effectiveSlug);
  const changingPlan = isStartingPaidPlan || effectiveSlug !== renewal?.planSlug || effectiveCycle !== renewal?.billingCycle;
  const cycleLabel = { monthly: 'Monthly', quarterly: 'Quarterly', yearly: 'Yearly' }[effectiveCycle];

  return (
    <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">Subscription</h1>
      </div>

      <PendingCheckoutNotice onResume={openCheckout} />

      {toast && (
        <div className={`p-3 rounded-lg border text-sm ${toast.type === 'success' ? 'bg-green-50 border-green-200 text-green-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {toast.message}
        </div>
      )}

      {state === 'locked' && (
        <div className="flex gap-3 rounded-2xl p-4 bg-red-50">
          <Lock className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-red-600">Your shop is paused</p>
            <p className="text-sm text-red-800 mt-0.5">Your subscription and grace period have ended. Pay below to pick up right where you left off. All your data is safe.</p>
          </div>
        </div>
      )}

      <div className={showCheckout ? "grid overflow-hidden rounded-2xl border border-slate-200 bg-white lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" : "rounded-2xl border border-slate-200 bg-white"}>
        <section className="min-w-0 p-5 sm:p-7" aria-labelledby="current-subscription-plan">
          <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5" style={{ backgroundColor: meta.bg }}>
              <StateIcon className="w-3.5 h-3.5" style={{ color: meta.fg }} />
              <span className="text-xs font-bold" style={{ color: meta.fg }}>{meta.label}</span>
            </div>
            {access?.cancelled && state === 'active' && <span className="text-xs font-medium text-slate-600">Cancelled · access until period end</span>}
          </div>

          <h2 id="current-subscription-plan" className="text-xl font-semibold tracking-tight text-slate-950 sm:text-2xl">{plan?.name ? `${plan.name} plan` : 'DuQana'}</h2>
          {!!plan?.tagline && <p className="text-sm text-gray-500 mt-0.5">{plan.tagline}</p>}

          <div className="h-px bg-gray-100 my-4" />

          {state === 'trialing' && (
            <InfoRow icon={Clock} label="Trial ends" value={`${expiresAt} · ${access?.daysLeft} day${access?.daysLeft === 1 ? '' : 's'} left`} />
          )}
          {state === 'active' && (
            <InfoRow icon={RefreshCw} label={access?.cancelled ? 'Access until' : 'Renews'} value={expiresAt ?? '-'} />
          )}
          {state === 'grace' && (
            <InfoRow icon={AlertCircle} label="Grace period" value={`${access?.graceDaysLeft} day${access?.graceDaysLeft === 1 ? '' : 's'} left to pay`} />
          )}
          {renewal && (
            <InfoRow icon={Users} label="Team size" value={`${renewal.staffCount} ${renewal.staffCount === 1 ? 'person' : 'people'}`} />
          )}
          {renewal && (
            <InfoRow
              icon={CreditCard}
              label={
                renewal.billingCycle === 'yearly'
                  ? 'Yearly price'
                  : renewal.billingCycle === 'quarterly'
                    ? '3-month price'
                    : 'Monthly price'
              }
              value={fmt(renewal.basePrice ?? renewal.amountDue, renewal.currency)}
            />
          )}

          {!!renewal?.additionalCharge && <p className="mb-3 text-xs text-slate-500">Includes {fmt(renewal.additionalCharge, renewal.currency)} additional charge for this billing period, before any discounts.</p>}

          {/* Mid-period team changes are postpaid and prorated, so an invoice
              can differ from the plan price. Itemise it rather than letting the
              owner wonder where an unexplained amount came from. */}
          {!!renewal?.seatCharges && (
            <>
              <InfoRow
                icon={Users}
                label="Team changes this period"
                value={`+${fmt(renewal.seatCharges, renewal.currency)}`}
              />
              {renewal.seatAdjustments?.length > 0 && (
                <ul className="mb-2.5 ml-6 space-y-1">
                  {renewal.seatAdjustments.map((adjustment, i) => (
                    <li key={i} className="flex items-center gap-2 text-xs text-gray-400">
                      <span className="flex-1">
                        {adjustment.label} · {adjustment.daysBilled} day{adjustment.daysBilled === 1 ? '' : 's'}
                      </span>
                      <span className="font-semibold">
                        {adjustment.amount < 0 ? '−' : '+'}
                        {fmt(Math.abs(adjustment.amount), renewal.currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <div className="h-px bg-gray-100 my-2" />
              <InfoRow icon={CreditCard} label="Current plan renewal before offers" value={fmt(renewal.amountDue, renewal.currency)} />
            </>
          )}

          {state === 'none' && (
            <>
              <p className="text-sm text-gray-500 mb-4">Your free trial is waiting. Activate it now. No payment needed to start.</p>
              <Button onClick={startTrial} loading={working} className="w-full">Activate free trial</Button>
              <button
                type="button"
                onClick={() => setShowPlanPicker((visible) => !visible)}
                className="w-full mt-3 text-sm font-semibold text-teal-700 hover:underline"
              >
                {showPlanPicker ? 'Hide plans' : 'Choose a paid plan'}
              </button>
            </>
          )}

          {canPay && <button type="button" onClick={() => setShowPlanPicker((visible) => !visible)} aria-expanded={showPlanPicker}
            className="mt-3 min-h-11 text-left text-sm font-semibold text-teal-800 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-teal-700">
            {showPlanPicker ? 'Hide plans' : 'Change plan or billing cycle'}
          </button>}
        </section>

        {showCheckout && (
          <section className="min-w-0 border-t border-teal-900/10 bg-teal-50/45 p-5 sm:p-7 lg:border-l lg:border-t-0" aria-labelledby="subscription-amount-due">
            <h2 id="subscription-amount-due" className="font-semibold text-slate-950">Total due today</h2>
            {!pricingUnavailable && <p className="mb-4 mt-1 text-3xl font-semibold tracking-tight tabular-nums text-teal-950 sm:text-4xl" aria-live="polite">{fmt(payAmount, payCurrency)}</p>}
            {changingPlan && checkoutPlan && <p className="mb-4 text-sm text-teal-900">{checkoutPlan.name} · {cycleLabel}</p>}
            {!pricingUnavailable && pricePreview && (promoDiscount > 0 || referralDiscount > 0) && (
              <dl className="mb-4 space-y-2 border-y border-teal-900/10 py-3 text-sm">
                <div className="flex justify-between gap-4">
                  <dt>Subtotal</dt><dd className="text-right tabular-nums">{fmt(payAmount + promoDiscount + referralDiscount, payCurrency)}</dd>
                </div>
                {promoDiscount > 0 && (
                  <div className="flex justify-between gap-4 text-teal-800">
                    <dt className="min-w-0 break-words">{promotionTitle ?? 'Promotion'}</dt>
                    <dd className="shrink-0 tabular-nums">−{fmt(promoDiscount, payCurrency)}</dd>
                  </div>
                )}
                {referralDiscount > 0 && (
                  <div className="flex justify-between gap-4 text-teal-800">
                    <dt>Referral credit</dt><dd className="shrink-0 tabular-nums">−{fmt(referralDiscount, payCurrency)}</dd>
                  </div>
                )}
              </dl>
            )}
            {pricingUnavailable && (
              <div className="mb-4 mt-2 flex min-h-16 flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4 text-sm text-slate-700" role="status">
                <span>{previewFailed && !refreshingPrice ? 'Couldn’t load the total.' : 'Confirming your total…'}</span>
                {previewFailed && !refreshingPrice ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => { void retryPricing(); }}>Retry</Button>
                ) : <span aria-hidden="true" className="h-5 w-20 rounded bg-slate-200 motion-safe:animate-pulse" />}
              </div>
            )}

            {!plansData && !isFreeActivation && (
              <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-slate-50 p-4 text-sm text-slate-700" role="status">
                {methodsError && !methodsLoading ? 'Couldn’t load payment methods.' : 'Loading payment methods…'}
                {methodsError && !methodsLoading && <Button size="sm" variant="outline" onClick={() => { void retryMethods(); }}>Retry</Button>}
              </div>
            )}
            {plansData && !availableMethods.length && !isFreeActivation && <p className="mb-3 text-sm text-amber-900" role="status">Subscription payment is temporarily unavailable. Contact support for help renewing.</p>}
            {isFreeActivation ? (
              <Button onClick={activateFree} disabled={!!pendingCheckout || !!checkoutError} loading={activating} className="w-full">
                Activate for free
              </Button>
            ) : (
              <div className="grid gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
                {availableMethods.map(({ id, label }, index) => (
                  <Button key={id} type="button" variant={index === 0 ? 'primary' : 'outline'}
                    disabled={pricingUnavailable || !!pendingCheckout || !!checkoutError} onClick={() => openCheckout(id)} className="min-h-11 motion-safe:active:scale-[0.98]">
                    {label}
                  </Button>
                ))}
              </div>
            )}
            {promo ? (
              <div className="flex items-center gap-2 mt-5 px-3 py-2 rounded-xl" style={{ backgroundColor: '#E6F4EA' }}>
                <Check className="w-4 h-4 shrink-0" style={{ color: '#15803D' }} />
                <span className="flex-1 text-sm font-semibold" style={{ color: '#15803D' }}>
                  {promo.code}
                </span>
                <button onClick={removePromo} className="text-xs font-semibold text-gray-500 hover:text-gray-700">
                  Remove
                </button>
              </div>
            ) : (
              <div className="mt-5">
                <div className="flex gap-2">
                  <input
                    value={promoInput}
                    onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(null); }}
                    placeholder="Promo code"
                    aria-label="Promo code"
                    className="min-w-0 flex-1 px-4 py-2.5 rounded-xl border border-gray-200 text-base font-semibold tracking-wide uppercase focus:outline-none focus:ring-2 focus:ring-[#0F766E]/30"
                    style={{ color: '#0F172A' }}
                  />
                  <Button onClick={applyPromo} disabled={!promoInput.trim()} loading={promoChecking} variant="outline">
                    Apply
                  </Button>
                </div>
                {promoError && <p className="mt-2 text-sm text-red-700">{promoError}</p>}
              </div>
            )}
          </section>
        )}
      </div>

      {showPlanPicker && plansData && (
        <div className="min-w-0 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm sm:p-6">
          <PlanCards
            plans={plansData.data.plans}
            staffCount={plansData.data.staffCount}
            currency={plansData.data.currency}
            billingCycle={effectiveCycle}
            onBillingCycleChange={setSelectedCycle}
            selectedSlug={effectiveSlug}
            onSelect={setSelectedSlug}
          />
        </div>
      )}

      <SubscriptionPaymentHistory />

      {subscription && subscription.status !== 'cancelled' && state !== 'locked' && (
        <button onClick={() => setConfirmCancelOpen(true)} className="w-full text-center py-3 text-sm font-semibold text-red-500 hover:text-red-600">
          Cancel subscription
        </button>
      )}

      <SubscriptionPayModal
        isOpen={payOpen !== null && payOpen !== 'bank'}
        method={payOpen === 'card' || payOpen === 'airtel' ? payOpen : 'mpesa'}
        amount={payAmount}
        currency={payCurrency}
        discount={promoDiscount > 0 ? { title: promotionTitle ?? 'Promotion', amount: promoDiscount } : undefined}
        billingCycle={effectiveCycle}
        planSlug={effectiveSlug ?? undefined}
        promoCode={promo?.code}
        defaultPhone={user?.shop?.phone}
        onClose={() => {
          setPayOpen(null);
          void queryClient.invalidateQueries({ queryKey: ['subscription-payment-history'] });
        }}
        onSuccess={() => {
          void queryClient.invalidateQueries({ queryKey: ['subscription-payment-history'] });
          setPayOpen(null);
          removePromo();
          invalidate();
          refetch();
        }}
      />

      <Modal isOpen={confirmCancelOpen} onClose={() => setConfirmCancelOpen(false)} title="Cancel subscription?">
        <p className="text-gray-600 mb-6">You keep full access until the end of your current period. You can re-subscribe anytime.</p>
        <div className="flex gap-3 justify-end">
          <Button variant="outline" onClick={() => setConfirmCancelOpen(false)}>Keep subscription</Button>
          <Button variant="danger" loading={working} onClick={doCancel}>Cancel subscription</Button>
        </div>
      </Modal>
    </div>
  );
}
