'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Smartphone, Clock, AlertCircle, LoaderCircle, ArrowRight, CreditCard } from 'lucide-react';
import Modal from '@/components/ui/Modal';
import SubscriptionPaymentReceipt from './SubscriptionPaymentReceipt';
import Button from '@/components/ui/Button';
import { useStkPoll, type StkStatus } from '@/hooks/useStkPoll';
import type { CheckoutProvider } from '@/lib/pendingSubscriptionCheckout';
import { useRestoreSubscriptionCheckout } from '@/hooks/usePendingSubscriptionCheckout';
import {
  initiateSubscriptionPayment,
  getSubscriptionPaymentStatus,
  recheckSubscriptionPayment,
  reconcileSubscriptionByMessage,
  type BillingCycle,
} from '@/services/subscription';

/**
 * The STK stages come from useStkPoll; 'input' and 'recover' are this
 * screen's own steps either side of it.
 */
type Stage = 'input' | 'initiating' | 'pending' | 'success' | 'failed' | 'cancelled' | 'timeout' | 'expired' | 'recover';

interface SubscriptionPayModalProps {
  isOpen: boolean;
  method: Exclude<CheckoutProvider, 'bank'>;
  /** Already final — the subscription page applies any promo before this is passed in. */
  amount: number;
  currency: string;
  discount?: { title: string; amount: number };
  billingCycle: BillingCycle;
  planSlug?: string;
  /** Validated on the subscription page; carried through so the owner isn't asked twice. */
  promoCode?: string;
  /** Prefill — the owner usually pays with their own line. */
  defaultPhone?: string;
  onClose: () => void;
  /** Called after the user acknowledges a successful payment. */
  onSuccess: () => void;
}

const statusHint: Partial<Record<Stage, string>> = {
  initiating: 'This usually takes a few seconds.',
  pending: 'Enter your PIN when the M-Pesa prompt appears. We’ll update this screen when Safaricom responds.',
  timeout: 'If money left your account, check this payment before paying again.',
  expired: 'If money left your account, check this payment before paying again.',
  cancelled: 'The M-Pesa prompt was dismissed. You can send a new prompt.',
  failed: 'You can try again. If you received a confirmation SMS, verify it below.',
};

const POLL_INTERVAL_MS = 3500;
const POLL_TIMEOUT_MS = 120_000;

const nationalPhone = (value: string) => value.replace(/\D/g, '').replace(/^(254|0)/, '').slice(0, 9);
const fmt = (amount: number, currency: string) => `${currency} ${amount.toLocaleString()}`;

/**
 * Owner-facing M-PESA STK Push flow for subscription payments, ported from
 * the mobile app's SubscriptionPayModal. The amount is displayed but never
 * sent — the server recomputes it. One idempotency key per attempt so a
 * retried initiate never double-prompts the phone.
 */
export default function SubscriptionPayModal({
  isOpen,
  method,
  amount,
  currency,
  discount,
  billingCycle,
  planSlug,
  promoCode,
  defaultPhone,
  onClose,
  onSuccess,
}: SubscriptionPayModalProps) {
  const [digits, setDigits] = useState(() => nationalPhone(defaultPhone ?? ''));
  // Kept so the recovery path can tell the owner which attempt it is chasing.
  const [checkoutUrl, setCheckoutUrl] = useState<string | null>(null);
  const [smsText, setSmsText] = useState('');
  const [recovering, setRecovering] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const verificationRef = useRef(false);
  const [recoverOpen, setRecoverOpen] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const phoneId = useId();
  const stageHeading = useRef<HTMLHeadingElement>(null);

  const methodName = method === 'card' ? 'Card' : method === 'airtel' ? 'Airtel Money' : 'M-Pesa';
  const stk = useStkPoll({
    initiate: async (idempotencyKey) => {
      const res = await initiateSubscriptionPayment(
        { provider: method, ...(method !== 'card' && { phoneNumber: '+254' + digits }), billingCycle, planSlug, promoCode, expectedAmount: amount },
        idempotencyKey
      );
      setCheckoutUrl(res.data.checkoutUrl ?? null);
      return { id: res.data.paymentId, status: res.data.checkoutReleased ? 'expired' : res.data.status as StkStatus, receipt: res.data.receipt, errorMessage: res.data.errorMessage };
    },
    poll: async (paymentId) => {
      const res = await getSubscriptionPaymentStatus(paymentId);
      setCheckoutUrl(res.data.checkoutUrl ?? null);
      return {
        status: res.data.checkoutReleased ? 'expired' : res.data.status as StkStatus,
        receipt: res.data.receipt,
        errorMessage: res.data.errorMessage,
      };
    },
    intervalMs: POLL_INTERVAL_MS,
    timeoutMs: POLL_TIMEOUT_MS,
    protectUnconfirmedAttempts: true,
  });

  useRestoreSubscriptionCheckout(isOpen, method, stk);
  useEffect(() => { if (!isOpen) setCheckoutUrl(null); }, [isOpen]);

  // The hook owns the STK stages; 'input' and 'recover' sit either side of it.
  const stage: Stage = recoverOpen ? 'recover' : stk.stage === 'idle' ? 'input' : stk.stage;
  const errorMessage = localError ?? stk.errorMessage;
  useEffect(() => {
    if (isOpen && stage !== 'input') stageHeading.current?.focus();
  }, [isOpen, stage]);

  const backToInput = () => {
    stk.reset();
    setCheckoutUrl(null);
    setRecoverOpen(false);
    setLocalError(null);
  };

  const reset = () => {
    backToInput();
    setSmsText('');
  };
  const handleClose = () => {
    const confirmed = stage === 'success';
    if (!stk.isUnconfirmed) reset();
    else { setRecoverOpen(false); setLocalError(null); }
    if (confirmed) onSuccess();
    else onClose();
  };
  const handleSuccess = () => {
    reset();
    onSuccess();
  };

  const phoneValid = method === 'card' || /^[17]\d{8}$/.test(digits);

  const pay = () => {
    if (!phoneValid) return;
    setLocalError(null);
    stk.start();
  };

  /**
   * Last-resort recovery: the owner pastes their M-Pesa confirmation SMS.
   * The text only helps the server find the right pending payment — it always
   * re-verifies with Safaricom directly, so a forged message proves nothing.
   */
  const recoverFromSms = async () => {
    if (!smsText.trim() || verificationRef.current) return;
    verificationRef.current = true;
    setRecovering(true);
    setLocalError(null);
    try {
      const res = await reconcileSubscriptionByMessage(smsText);
      if (res.data.status === 'success') {
        setRecoverOpen(false);
        stk.resolveExternally({ id: res.data.paymentId, status: 'success', receipt: res.data.receipt });
      } else {
        setLocalError(res.message);
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setLocalError(e.response?.data?.message ?? 'We could not verify that payment. Please contact support.');
    } finally {
      verificationRef.current = false;
      setRecovering(false);
    }
  };

  const recheck = async () => {
    if (!stk.id || verificationRef.current) return;
    verificationRef.current = true;
    setRechecking(true);
    setLocalError(null);
    try {
      const res = await recheckSubscriptionPayment(stk.id);
      setCheckoutUrl(res.data.checkoutUrl ?? null);
      stk.resolveExternally({ id: res.data.paymentId, status: res.data.checkoutReleased ? 'expired' : res.data.status as StkStatus, receipt: res.data.receipt, errorMessage: res.data.errorMessage });
      if (res.data.status === 'pending' && !res.data.checkoutReleased && !res.data.errorMessage) {
        setLocalError('This payment is still pending. You can leave checkout and check again from the subscription page.');
      }
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setLocalError(e.response?.data?.message ?? 'We could not check this payment. Please try checking again.');
    } finally {
      verificationRef.current = false;
      setRechecking(false);
    }
  };

  const isBusy = stage === 'initiating' || stage === 'pending';
  const isTerminalFailure = stage === 'failed' || stage === 'cancelled' || stage === 'timeout' || stage === 'expired';

  const waitingForPhone = method !== 'card' && stage === 'pending' && !errorMessage;
  const continueCard = method === 'card' && stage === 'pending' && checkoutUrl?.startsWith('https://checkout.paystack.com/') ? checkoutUrl : null;
  const verificationBusy = rechecking || recovering;
  const delayed = stk.isUnconfirmed || stage === 'expired';
  const actionClass = 'min-h-11 w-full motion-safe:active:scale-[0.98]';

  return (
    <Modal isOpen={isOpen} onClose={handleClose} dismissible={stage !== 'initiating' && !verificationBusy} title={stage === 'success' ? 'Subscription receipt' : method === 'card' ? 'Pay with card' : 'Pay with ' + methodName}>
      {stage === 'input' && (
        <form className="space-y-5" onSubmit={(event) => { event.preventDefault(); pay(); }}>
          <div className="rounded-xl bg-slate-50 px-4 py-3">
            <p className="text-sm font-medium text-slate-600">Amount due · {billingCycle === 'yearly' ? 'Yearly' : billingCycle === 'quarterly' ? 'Quarterly' : 'Monthly'}</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-950">{fmt(amount, currency)}</p>
            {discount && <p className="mt-1 break-words text-sm text-teal-800">{discount.title} · −{fmt(discount.amount, currency)}</p>}
          </div>
          {method !== 'card' && <div>
            <label htmlFor={phoneId} className="mb-2 block text-sm font-semibold text-slate-900">{methodName} phone number</label>
            <div className="flex min-h-12 items-center overflow-hidden rounded-xl border border-slate-300 focus-within:border-teal-700 focus-within:ring-2 focus-within:ring-teal-700/20">
              <span aria-hidden="true" className="self-stretch border-r border-slate-200 bg-slate-50 px-3 py-3 text-sm font-medium text-slate-700">+254</span>
              <input id={phoneId} aria-describedby={phoneId + '-help'} type="tel" inputMode="tel" autoComplete="tel-national"
                value={digits} onChange={(event) => setDigits(nationalPhone(event.target.value))}
                placeholder="712 345 678" className="min-w-0 flex-1 bg-white px-3 py-2.5 text-base tabular-nums text-slate-950 outline-none" />
            </div>
            <p id={phoneId + '-help'} className="mt-2 text-sm text-slate-600">We’ll send a prompt to this number. Enter your wallet PIN on your phone.</p>
          </div>}
          {method === 'card' && <p className="text-sm text-slate-600">You’ll enter your card details on Paystack’s checkout page.</p>}
          <Button type="submit" disabled={!phoneValid} className={actionClass}>{method === 'card' ? 'Prepare card checkout' : 'Send payment prompt'} <ArrowRight size={16} aria-hidden="true" /></Button>
        </form>
      )}

      {(isBusy || isTerminalFailure) && (
        <div className="space-y-5">
          <div className="flex items-start gap-3">
            <span className={'grid size-10 shrink-0 place-items-center rounded-xl ' + (isBusy ? 'bg-teal-50 text-teal-800' : delayed ? 'bg-amber-50 text-amber-800' : 'bg-slate-100 text-slate-700')}>
              {continueCard ? <CreditCard size={20} aria-hidden="true" /> : waitingForPhone ? <Smartphone size={20} aria-hidden="true" /> : isBusy ? <LoaderCircle size={20} aria-hidden="true" className="motion-safe:animate-spin" /> : delayed ? <Clock size={20} aria-hidden="true" /> : <AlertCircle size={20} aria-hidden="true" />}
            </span>
            <div className="min-w-0">
              <h3 ref={stageHeading} tabIndex={-1} className="font-semibold text-slate-950 outline-none">
                {stage === 'initiating' ? (method === 'card' ? 'Preparing card checkout' : 'Sending payment prompt') : waitingForPhone ? 'Check your phone' : continueCard ? 'Card checkout is ready' : isBusy ? 'Checking your payment' : delayed ? 'Payment still unconfirmed' : stage === 'cancelled' ? 'Payment cancelled' : 'Payment didn’t go through'}
              </h3>
              <p role="status" className="mt-1 break-words text-sm leading-relaxed text-slate-600">{errorMessage ?? (continueCard ? 'Complete your payment on Paystack. You’ll return here when you finish.' : waitingForPhone ? 'Approve the prompt on your phone. We’ll update this screen when the provider responds.' : method === 'card' && stage === 'pending' ? 'We’ll update this screen once the provider confirms your payment.' : statusHint[stage])}</p>
            </div>
          </div>
          {continueCard && <a href={continueCard} className="flex min-h-11 items-center justify-center gap-2 rounded-control bg-teal-700 px-4 text-sm font-semibold text-white hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700">Continue to Paystack <ArrowRight size={16} aria-hidden="true" /></a>}
          {stage === 'pending' && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Button type="button" variant="outline" loading={rechecking} disabled={!stk.id} onClick={recheck} className={actionClass}>{rechecking ? 'Checking status…' : 'Check status'}</Button>
              <Button type="button" variant="ghost" onClick={handleClose} disabled={rechecking} className={actionClass}>Leave and check later</Button>
            </div>
          )}
          {isTerminalFailure && (
            <div className="space-y-2">
              {delayed && stk.id ? (
                <Button type="button" onClick={recheck} loading={rechecking} className={actionClass}>{rechecking ? 'Checking status…' : 'Check payment status'}</Button>
              ) : delayed && stk.initiationUncertain ? (
                <Button type="button" onClick={() => { setLocalError(null); stk.start(); }} className={actionClass}>Recover payment request</Button>
              ) : (
                <Button type="button" onClick={backToInput} className={actionClass}>Try again</Button>
              )}
              {method === 'mpesa' && <Button type="button" onClick={() => { setLocalError(null); setRecoverOpen(true); }} disabled={rechecking} variant="ghost" className={actionClass}>I have an M-Pesa confirmation SMS</Button>}
            </div>
          )}
        </div>
      )}

      {stage === 'success' && <SubscriptionPaymentReceipt paymentId={stk.id} provider={methodName} onDone={handleSuccess} />}

      {stage === 'recover' && (
        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void recoverFromSms(); }}>
          <div>
            <h3 ref={stageHeading} tabIndex={-1} className="font-semibold text-slate-950 outline-none">Verify a payment</h3>
            <p className="mt-1 text-sm text-slate-600">Paste the confirmation SMS from Safaricom to look up the payment.</p>
          </div>
          <textarea aria-label="M-Pesa confirmation SMS" value={smsText} onChange={(event) => setSmsText(event.target.value)}
            rows={4} placeholder="Paste the full M-Pesa message" disabled={recovering}
            className="block w-full rounded-xl border border-slate-300 px-3 py-2 text-base text-slate-950 outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20" />
          {localError && <p role="alert" className="text-sm text-red-700">{localError}</p>}
          <Button type="submit" disabled={!smsText.trim()} loading={recovering} className={actionClass}>{recovering ? 'Verifying payment…' : 'Verify payment'}</Button>
          <Button type="button" onClick={() => { setRecoverOpen(false); setLocalError(null); }} disabled={recovering} variant="ghost" className={actionClass}>Back</Button>
        </form>
      )}
    </Modal>
  );
}
