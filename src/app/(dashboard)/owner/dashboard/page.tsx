'use client';
import { PriceAlertCard } from '@/components/inventory/PriceAlerts';
import DataLoadError from '@/components/ui/DataLoadError';

import { useQuery } from '@tanstack/react-query';
import { ShoppingCart } from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import { ShopTotals, ShopActivity } from '@/components/dashboard/ShopOverview';
import TrialBanner from '@/components/subscription/TrialBanner';
import DailyBrief from '@/components/dashboard/DailyBrief';
import NeedsAttention from '@/components/dashboard/NeedsAttention';
import QuickActions from '@/components/dashboard/QuickActions';
import DepletionSection from '@/components/dashboard/DepletionSection';
import { useOwnerAttention } from '@/hooks/useAttention';
import { buildDailyBrief } from '@/utils/dailyBrief';
import { getOwnerDashboard, type OwnerDashboardData } from '@/services/dashboard';
import { useShop } from '@/hooks/useShop';

export default function OwnerDashboardPage() {
  const { currency, purchasingEnabled } = useShop();
  const { data, isLoading, isError, refetch } = useQuery<OwnerDashboardData>({
    queryKey: ['owner-dashboard'],
    meta: { errorHandledLocally: true },
    queryFn: getOwnerDashboard,
  });

  // Shops price in their own currency; this used to say KES to everyone.
  const fmt = (n?: number) => `${currency} ${(n ?? 0).toLocaleString()}`;

  const brief = buildDailyBrief(data, fmt);
  const attention = useOwnerAttention(data);

  if (isError && !data) return <DataLoadError label="dashboard" onRetry={() => { void refetch(); }} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">Business overview</p>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: '#0F172A' }}>Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">{format(new Date(), 'EEEE, d MMMM yyyy')}</p>
        </div>
        <Link href="/owner/sales" className="inline-flex min-h-11 items-center gap-2 rounded-control bg-[#0F766E] px-4 py-2.5 text-sm font-semibold text-white transition-[background-color,box-shadow,transform] duration-200 hover:bg-[#115E59] hover:shadow-elevation-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 active:scale-[0.99]">
          <ShoppingCart className="h-4 w-4" aria-hidden="true" />
          New sale
        </Link>
      </div>

      <TrialBanner />
      {isError && data && <div role="status" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"><span>Showing saved dashboard figures. They may be outdated.</span><button className="font-semibold underline" onClick={() => { void refetch(); }}>Retry</button></div>}

      {/* Stats lead the page — the numbers a desktop dashboard exists to show
          shouldn't sit below three stacked full-width banners first. */}
      <ShopTotals data={data} isLoading={isLoading} fmt={fmt} />
      <PriceAlertCard />
      <NeedsAttention items={attention} />

      <ShopActivity data={data} isLoading={isLoading} fmt={fmt} />

      <QuickActions purchasingEnabled={purchasingEnabled} />

      <DailyBrief bullets={brief} />

      <DepletionSection />
    </div>
  );
}
