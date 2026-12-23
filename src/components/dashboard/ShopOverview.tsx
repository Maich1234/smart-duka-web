import {
  TrendingUp,
  ShoppingCart,
  Package,
  AlertTriangle,
  ArrowRight,
} from 'lucide-react';
import Link from 'next/link';
import { format } from 'date-fns';
import StatsCard from '@/components/dashboard/StatsCard';
import Card from '@/components/ui/Card';
import Badge from '@/components/ui/Badge';
import { SkeletonBlock, SkeletonRows } from '@/components/ui/Skeleton';
import type { OwnerDashboardData } from '@/services/dashboard';

interface Props {
  data?: OwnerDashboardData;
  isLoading: boolean;
  fmt: (value?: number) => string;
  preview?: boolean;
}

export function ShopTotals({ data, isLoading, fmt }: Props) {
  return (
      <section aria-labelledby="dashboard-stats-heading">
      <p id="dashboard-stats-heading" className="sr-only">Today at a glance</p>
      {isLoading ? (
        <div role="status" aria-label="Loading dashboard statistics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <span className="sr-only">Loading dashboard statistics</span>
          {[0, 1, 2].map((item) => <SkeletonBlock key={item} className="h-24 rounded-card bg-white" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          <StatsCard
            icon={TrendingUp}
            label="Today's Sales"
            value={fmt(data?.todaySalesTotal)}
            iconColor="#0F766E"
            iconBg="#CCFBF1"
          />
          <StatsCard
            icon={ShoppingCart}
            label="Transactions"
            value={data ? data.transactionsToday : 'Unavailable'}
            iconColor="#C8932A"
            iconBg="#FEF3C7"
          />
          <StatsCard
            icon={Package}
            label="Total Products"
            value={data ? data.totalProducts : 'Unavailable'}
            iconColor="#14B8A6"
            iconBg="#CCFBF1"
          />
        </div>
      )}
      </section>

  );
}

export function ShopActivity({ data, isLoading, fmt, preview }: Props) {
  return (
      <div className="grid lg:grid-cols-3 gap-6">
        {/* Recent Transactions */}
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between mb-5">
            <div className="text-base font-bold" style={{ color: '#0F172A' }}>Recent Transactions</div>
            {!preview && (<Link href="/owner/sales" className="text-xs font-semibold flex items-center gap-1" style={{ color: '#0F766E' }}>
              View all <ArrowRight className="w-3 h-3" />
            </Link>)}
          </div>
          {isLoading ? (
            <SkeletonRows rows={4} />
          ) : (data?.recentTransactions || []).length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">No transactions yet today.</p>
          ) : (
            <div className="space-y-3">
              {(data?.recentTransactions || []).map((tx) => (
                <div key={tx._id} className="flex items-center justify-between p-3 rounded-control bg-gray-50">
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#CCFBF1' }}>
                      <ShoppingCart className="w-4 h-4" style={{ color: '#0F766E' }} />
                    </div>
                    <div>
                      <p className="text-sm font-medium" style={{ color: '#0F172A' }}>
                        {tx.items?.[0]?.productName || 'Sale'}
                        {(tx.items?.length ?? 0) > 1 ? ` +${tx.items!.length - 1} more` : ''}
                      </p>
                      <p className="text-xs text-gray-400">{format(new Date(tx.createdAt), 'HH:mm')}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold tabular-nums" style={{ color: '#0F766E' }}>
                      {fmt(tx.totalAmount)}
                    </p>
                    <Badge color={tx.paymentMethod === 'mpesa' ? 'teal' : 'gray'}>
                      {tx.paymentMethod || 'cash'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Low Stock Alerts */}
        <Card>
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-500" />
              <div className="text-base font-bold" style={{ color: '#0F172A' }}>Low Stock</div>
            </div>
            {!preview && (<Link href="/owner/inventory" className="text-xs font-semibold flex items-center gap-1" style={{ color: '#0F766E' }}>
              View all <ArrowRight className="w-3 h-3" />
            </Link>)}
          </div>
          {isLoading ? (
            <div role="status" aria-label="Loading low stock items" className="space-y-4">
              <span className="sr-only">Loading low stock items</span>
              {[0, 1, 2, 3].map((item) => <SkeletonBlock key={item} className="h-8 bg-slate-100" />)}
            </div>
          ) : (data?.lowStockItems || []).length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-8">All products are well-stocked!</p>
          ) : (
            <div className="space-y-3">
              {(data?.lowStockItems || []).slice(0, 6).map((product) => (
                <div key={product._id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium truncate max-w-35" style={{ color: '#0F172A' }}>{product.name}</p>
                    <p className="text-xs text-gray-400">{fmt(product.sellingPrice)}</p>
                  </div>
                  <Badge color={product.quantity === 0 ? 'red' : 'yellow'}>
                    {product.quantity} left
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

  );
}
