'use client';

import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import Button from '@/components/ui/Button';
import { usePendingSubscriptionCheckout } from '@/hooks/usePendingSubscriptionCheckout';
import { clearRetiredCheckout, recordCheckoutStatus, rememberServerCheckout, type CheckoutProvider } from '@/lib/pendingSubscriptionCheckout';
import { getUnfinishedSubscriptionCheckout } from '@/services/subscription';

export default function PendingCheckoutNotice({ onResume }: { onResume: (provider: CheckoutProvider) => void }) {
  const { scope, pending, error } = usePendingSubscriptionCheckout();
  const query = useQuery({
    queryKey: ['unfinished-subscription-checkout', scope],
    enabled: !!scope,
    queryFn: getUnfinishedSubscriptionCheckout,
    staleTime: 0,
    retry: false,
    refetchInterval: pending ? 30_000 : false,
  });
  const olderPayment = query.data?.data.olderPayment;
  useEffect(() => {
    // Cached recovery data may describe an attempt that has since completed.
    // Only adopt a successful lookup completed during this mount.
    if (!query.isFetchedAfterMount || query.isFetching || query.isError) return;
    const checkout = query.data?.data.checkout;
    if (scope && olderPayment?.checkoutReleased) {
      try { recordCheckoutStatus(scope, olderPayment.paymentId, 'expired'); } catch { /* Storage errors appear in the notice. */ }
    }
    if (scope && pending?.provider === 'bank' && checkout?.provider !== 'bank') {
      try { clearRetiredCheckout(scope); } catch { /* Storage errors appear in the notice. */ }
    }
    if (checkout && scope) {
      try { rememberServerCheckout(scope, checkout); } catch { /* Show the storage error below. */ }
    }
  }, [query.data, query.isFetchedAfterMount, query.isFetching, query.isError, scope, olderPayment, pending?.provider]);
  if (error) return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert">{error}</div>;
  if (pending?.provider === 'bank') return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
    <p>A previous payment needs reconciliation. If you were charged, contact support before paying again.</p>
    {pending.paymentId && <p className="mt-1 break-all">Payment reference {pending.paymentId}</p>}
  </div>;
  if (pending) return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4" role="status">
    <p className="text-sm text-amber-900">You have an unfinished subscription payment. Check it before starting another.</p>
    <Button type="button" onClick={() => onResume(pending.provider)} className="mt-3">Continue payment check</Button>
  </div>;
  if (query.isError) return <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="status">
    <p>We could not check your previous payment.</p>
    <button type="button" onClick={() => { query.refetch(); }} className="mt-2 font-semibold underline">Check again</button>
  </div>;
  return null;
}
