'use client';

import { useState } from 'react';
import { RotateCcw, ShoppingCart } from 'lucide-react';
import { ShopActivity, ShopTotals } from '@/components/dashboard/ShopOverview';
import type { OwnerDashboardData } from '@/services/dashboard';

const fmt = (amount = 0) => 'KES ' + amount.toLocaleString('en-KE');
function sale(productName: string, totalAmount: number, paymentMethod: string, time: string) {
  return { _id: time, items: [{ productName }], totalAmount, paymentMethod, createdAt: '2026-04-07T' + time };
}

export default function ShopDemo() {
  const [sold, setSold] = useState(false);
  const data: OwnerDashboardData = {
    todaySalesTotal: sold ? 18515 : 18450, transactionsToday: sold ? 43 : 42, totalProducts: 216,
    mpesaSalesTotal: sold ? 12165 : 12100, cashSalesTotal: 6350, currentStockValue: sold ? 92535 : 92600,
    recentTransactions: [
      ...(sold ? [sale('Milk, 500 ml', 65, 'mpesa', '14:38')] : []),
      sale('Maize flour, 2 kg', 180, 'cash', '14:35'),
      sale('Cooking oil, 1 L', 320, 'mpesa', '14:28'),
      sale('Bread, 400 g', 65, 'cash', '14:20'),
    ].slice(0, 3),
    lowStockItems: [
      { _id: 'milk', name: 'Milk, 500 ml', quantity: sold ? 2 : 3, sellingPrice: 65, lowStockAlert: 5 },
      { _id: 'rice', name: 'Rice, 1 kg', quantity: 4, sellingPrice: 175, lowStockAlert: 5 },
      { _id: 'sugar', name: 'Sugar, 1 kg', quantity: 0, sellingPrice: 160, lowStockAlert: 5 },
      { _id: 'tea', name: 'Tea, 250 g', quantity: 2, sellingPrice: 130, lowStockAlert: 5 },
    ],
  };
  const Icon = sold ? RotateCcw : ShoppingCart;
  return <div className="shop-demo hero-visual" role="group" aria-label="Try the DuQana owner dashboard with local sample shop data">
    <div className="demo-head"><strong>DuQana dashboard</strong><span>Interactive demo · sample shop</span></div>
    <div className="demo-screen">
      <ShopTotals data={data} fmt={fmt} isLoading={false} />
      <ShopActivity data={data} fmt={fmt} isLoading={false} preview />
    </div>
    <div className="demo-action">
      <span role="status">{sold ? 'M-Pesa sale recorded · 2 left' : 'Try a sale · Milk, 500 ml'}</span>
      <button type="button" onClick={() => setSold(!sold)}><Icon size={16} aria-hidden />{sold ? 'Reset demo' : 'Sell for KES 65'}</button>
    </div>
  </div>;
}
