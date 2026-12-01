'use client';

import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import DocumentPrinter from '@/components/documents/DocumentPrinter';
import Button from '@/components/ui/Button';
import { getSubscriptionPaymentStatus } from '@/services/subscription';

/** Mounted only after server-confirmed success. Read the settled amount rather
 * than presenting the checkout estimate as the amount actually paid. */
export default function SubscriptionPaymentReceipt({ paymentId, provider, onDone }: {
  paymentId: string | null;
  provider: 'M-Pesa' | 'Card' | 'Airtel Money';
  onDone: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const query = useQuery({
    queryKey: ['subscription-payment-receipt', paymentId],
    enabled: !!paymentId,
    networkMode: 'always',
    retry: false,
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const result = await getSubscriptionPaymentStatus(paymentId!);
      if (result.data.status !== 'success') throw new Error('The payment receipt is not ready yet. Please check again.');
      return result.data;
    },
  });
  const payment = query.data;
  const confirmedProvider = payment?.provider === 'mpesa' ? 'M-Pesa' : payment?.provider === 'bank' ? 'Paystack' : payment?.provider === 'card' ? 'Card' : payment?.provider === 'airtel' ? 'Airtel Money' : provider;
  const amount = payment ? new Intl.NumberFormat('en-KE', { style: 'currency', currency: payment.currency }).format(payment.amount) : undefined;
  return <div className="space-y-5">
    <div className="flex items-start gap-3" role="status">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-800"><CircleCheck size={20} aria-hidden="true" /></span>
      <div>
        <h3 tabIndex={-1} ref={heading} className="font-semibold text-slate-950 outline-none">Payment confirmed</h3>
        <p className="mt-1 text-sm text-slate-600">{payment?.duplicateOf ? payment.errorMessage || 'This payment is under review.' : 'Your payment went through.'}</p>
      </div>
    </div>
    <DocumentPrinter kind="receipt" shopName="DuQana subscription" total={amount}
      state={payment ? 'ready' : paymentId && !query.isError ? 'loading' : 'error'}
      error="Receipt details are unavailable. Your payment is confirmed."
      onRetry={paymentId ? () => { void query.refetch(); } : undefined}>
      {payment && <dl className="space-y-3 text-sm text-slate-700">
        <div className="flex justify-between gap-3 font-semibold text-slate-950"><dt>Total paid</dt><dd className="text-right tabular-nums">{amount}</dd></div>
        <div className="flex justify-between gap-3"><dt>Paid via</dt><dd className="text-right">{payment.amount === 0 ? 'Subscription discount' : confirmedProvider}</dd></div>
        <div className="flex justify-between gap-3"><dt>Reference</dt><dd className="min-w-0 break-all text-right">{payment.receipt || payment.paymentId}</dd></div>
        {payment.periodEnd && <div className="flex justify-between gap-3"><dt>Period ends</dt><dd className="text-right">{new Date(payment.periodEnd).toLocaleDateString('en-KE', { dateStyle: 'medium' })}</dd></div>}
      </dl>}
    </DocumentPrinter>
    <Button type="button" onClick={onDone} className="min-h-11 w-full motion-safe:active:scale-[0.98]">Back to subscription</Button>
  </div>;
}
