'use client';
import { useSubscription } from '@/hooks/useSubscription';

import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search, ShoppingCart, History, Banknote, Smartphone,
  Trash2, Plus, Minus, TrendingUp, TrendingDown,
  Receipt, Package, CheckCircle, ArrowRight,
  Filter, ChevronDown, ExternalLink, Printer,
} from 'lucide-react';
import { format } from 'date-fns';
import api from '@/lib/api';
import {
  CASH_METHOD_KEY, MPESA_METHOD_KEY, methodIcon, resolveSaleMethods, saleMethodLabel,
} from '@/lib/paymentMethods';
import { useAuthStore } from '@/store/authStore';
import { useShop } from '@/hooks/useShop';
import { usePreloadedLogo } from '@/hooks/useLogoPreload';
import MpesaPaymentModal from '@/components/payments/MpesaPaymentModal';
import RefundSaleSection, { SaleStatusBadge, type RefundInfo } from '@/components/sales/RefundSaleSection';
import VoidSaleSection from '@/components/sales/VoidSaleSection';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Spinner from '@/components/ui/Spinner';
import Table, { type Column } from '@/components/ui/Table';
import TableEmptyState from '@/components/ui/TableEmptyState';
import { buildReceiptHtml, printReceiptHtml } from '@/utils/receiptHtml';
import { useMoney } from '@/lib/money';
import { availableToAdd, clampQty, stepFor, negativeStockAfter } from '@/lib/stock';

// ─── Types ─────────────────────────────────────────────────────────────────
type ProductType = 'standard' | 'variable' | 'weighted' | 'refillable' | 'service' | 'bundle' | 'configurable';
interface Product {
  _id: string; name: string; sellingPrice: number; costPrice?: number;
  quantity: number; unitOfMeasure: string; category: string;
  productType: ProductType; trackInventory: boolean; lowStockAlert: number;
  minPrice?: number; maxPrice?: number; allowPriceOverride?: boolean;
  variants?: { _id: string; name: string; sellingPrice: number; quantity: number }[];
}
interface CartEntry {
  product: Product; qty: number; unitPrice: number;
  variantId?: string; variantName?: string;
}
interface SaleItem {
  _id?: string; name?: string; productName?: string; quantity: number;
  unitPrice: number; subtotal: number; variantName?: string;
}
interface Sale {
  _id: string; invoiceNumber: string; totalAmount: number;
  paymentMethod: string; paymentMethodLabel?: string; createdAt: string;
  items: SaleItem[]; staff?: { _id: string; name: string };
  receiptToken?: string; mpesaReceiptNumber?: string;
  status?: 'completed' | 'voided' | 'refund_pending' | 'refunded';
  refund?: RefundInfo;
}
interface SalesStats {
  totalSales: number; cashTotal: number; mpesaTotal: number;
  transactionCount: number; avgSale: number; percentageChange: number;
  cashCount: number; mpesaCount: number;
}
type PayFilter = string;
type Tab = 'new' | 'history';


const cartKey = (e: CartEntry) => `${e.product._id}:${e.variantId ?? ''}`;

// ─── Quantity modal ─────────────────────────────────────────────────────────
function QuantityModal({ product, inCart, onConfirm, onClose }: {
  product: Product;
  /** Units of this product already in the basket, keyed by variant. */
  inCart: (variantId?: string) => number;
  onConfirm: (qty: number, price: number, variantId?: string, variantName?: string) => void;
  onClose: () => void;
}) {
  const fmt = useMoney();
  const [qtyText, setQtyText] = useState('1');
  const [price, setPrice] = useState(product.sellingPrice);
  const [variantId, setVariantId] = useState(product.variants?.[0]?._id ?? '');
  const selectedVariant = product.variants?.find((v) => v._id === variantId);
  const effectivePrice = selectedVariant ? selectedVariant.sellingPrice : price;
  // Subtracts what's already in the basket, so adding the same product
  // twice can't quietly exceed the shelf.
  const max = availableToAdd(product, variantId || undefined, inCart(variantId || undefined));
  const isWeighted = product.productType === 'weighted' || product.productType === 'refillable';
  const step = stepFor(product.productType);
  const qty = parseFloat(qtyText);
  // Typed quantities are never rewritten — being silently corrected at a
  // till is worse than being told. Selling past what's on hand is allowed
  // (the shop owner is alerted at checkout), so overStock is a heads-up, not
  // a block — only belowMin (genuinely invalid input) disables Add.
  const overStock = Number.isFinite(max) && qty > max;
  const belowMin = !Number.isFinite(qty) || qty < step;
  const qtyProblem = belowMin
    ? `Enter at least ${step}${isWeighted ? ` ${product.unitOfMeasure}` : ''}.`
    : '';
  const qtyWarning = !belowMin && overStock
    ? `Only ${max} ${product.unitOfMeasure} available${inCart(variantId || undefined) > 0 ? ' after what is already in the cart' : ''}, this will take stock ${qty - max} negative.`
    : '';
  const canOverridePrice = product.productType === 'variable' || (product.productType === 'service' && product.allowPriceOverride);

  return (
    <Modal isOpen onClose={onClose} size="sm">
      <>
        <h3 className="font-bold text-lg mb-4" style={{ color: '#0F172A' }}>Add to Cart</h3>
        <p className="text-sm font-medium text-gray-600 mb-4">{product.name}</p>

        {product.productType === 'configurable' && product.variants && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Variant</label>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => (
                <button key={v._id} onClick={() => setVariantId(v._id)}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${variantId === v._id ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-gray-200 text-gray-600'}`}>
                  {v.name} ({fmt(v.sellingPrice)})
                  {v.quantity === 0 && <span className="ml-1 text-red-400 text-xs">(out)</span>}
                </button>
              ))}
            </div>
          </div>
        )}

        {canOverridePrice && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
              Price {product.minPrice ? `(min ${fmt(product.minPrice)})` : ''} {product.maxPrice ? `(max ${fmt(product.maxPrice)})` : ''}
            </label>
            <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} min={product.minPrice ?? 0}
              className="w-full px-3 py-2.5 rounded-control border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-teal-200" />
          </div>
        )}

        <div className="mb-6">
          <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">
            Quantity{isWeighted ? ` (${product.unitOfMeasure})` : ''}
          </label>
          <div className="flex items-center gap-3">
            <button onClick={() => setQtyText(String(clampQty((parseFloat(qtyText) || step) - step, step, Infinity)))}
              className="w-10 h-10 rounded-control border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition-colors">
              <Minus className="w-4 h-4 text-gray-600" />
            </button>
            <input type="number" value={qtyText} onChange={(e) => setQtyText(e.target.value)}
              step={step} min={step}
              className="flex-1 text-center text-xl font-bold py-2.5 rounded-control border border-gray-200 outline-none focus:ring-2 focus:ring-teal-200" style={{ color: '#0F172A' }} />
            <button onClick={() => setQtyText(String(clampQty((parseFloat(qtyText) || 0) + step, step, Infinity)))}
              className="w-10 h-10 rounded-control border border-gray-200 flex items-center justify-center hover:bg-gray-50 transition-colors disabled:opacity-40">
              <Plus className="w-4 h-4 text-gray-600" />
            </button>
          </div>
          {qtyProblem ? (
            <p className="text-xs mt-1.5 text-center font-medium" style={{ color: '#B91C1C' }}>{qtyProblem}</p>
          ) : qtyWarning ? (
            <p className="text-xs mt-1.5 text-center font-medium" style={{ color: '#B91C1C' }}>{qtyWarning}</p>
          ) : Number.isFinite(max) ? (
            <p className="text-xs mt-1.5 text-center" style={{ color: max === 0 ? '#B91C1C' : '#9CA3AF' }}>
              {max === 0 ? 'All remaining stock is already in the cart' : `${max} ${product.unitOfMeasure} available`}
            </p>
          ) : null}
        </div>

        <div className="flex items-center justify-between mb-4 p-3 rounded-control" style={{ backgroundColor: '#F0FDFA' }}>
          <span className="text-sm font-medium text-gray-600">Subtotal</span>
          <span className="text-lg font-bold" style={{ color: '#0F766E' }}>{fmt(effectivePrice * (Number.isFinite(qty) ? qty : 0))}</span>
        </div>

        <button onClick={() => onConfirm(qty, effectivePrice, variantId || undefined, selectedVariant?.name)}
          disabled={!!qtyProblem}
          className="w-full py-3 rounded-control font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed transition-all" style={{ backgroundColor: '#0F766E' }}>
          Add to Cart
        </button>
      </>
    </Modal>
  );
}

// ─── Sale Detail Modal ──────────────────────────────────────────────────────
function SaleDetailModal({ sale, shopName, shopConfig, onClose }: {
  sale: Sale; shopName: string;
  shopConfig: { phone?: string; currency?: string; thankYouNote?: string; logoUrl?: string; motto?: string };
  onClose: () => void;
}) {
  const fmt = useMoney();
  const receiptUrl = sale.receiptToken ? `${window.location.origin}/r/${sale.receiptToken}` : null;
  const [printing, setPrinting] = useState(false);

  const handlePrint = () => {
    setPrinting(true);
    try {
      const html = buildReceiptHtml(sale, shopName, shopConfig.phone, shopConfig.currency, sale.staff?.name, shopConfig.thankYouNote, shopConfig.logoUrl, shopConfig.motto);
      printReceiptHtml(html);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="md">
      {/* -m-6 cancels Modal's own padding so the header can stick above the
          scrolling body exactly as it did in the hand-rolled version. */}
      <div className="-m-6 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="p-5 border-b border-gray-100 sticky top-0 bg-white z-10">
          <h3 className="font-bold text-base" style={{ color: '#0F172A' }}>Sale Details</h3>
          <p className="text-xs text-gray-500 mt-0.5">#{sale.invoiceNumber}</p>
        </div>

        <div className="p-5 space-y-4">
          {/* Meta */}
          <div className="grid grid-cols-3 gap-3">
            {[
              { label: 'Date', value: format(new Date(sale.createdAt), 'dd MMM yyyy') },
              { label: 'Time', value: format(new Date(sale.createdAt), 'HH:mm') },
              { label: 'Cashier', value: sale.staff?.name ?? '-' },
            ].map((m) => (
              <div key={m.label} className="bg-gray-50 rounded-control p-3 text-center">
                <p className="text-xs text-gray-400 mb-0.5">{m.label}</p>
                <p className="text-xs font-semibold" style={{ color: '#0F172A' }}>{m.value}</p>
              </div>
            ))}
          </div>

          {/* Items */}
          <div>
            <div className="flex items-center gap-2 mb-3">
              <Package className="w-4 h-4" style={{ color: '#0F766E' }} />
              <p className="text-sm font-semibold" style={{ color: '#0F172A' }}>Items ({sale.items.length})</p>
            </div>
            <div className="space-y-2">
              {sale.items.map((item, i) => (
                <div key={i} className="flex justify-between items-center py-2.5 border-b border-gray-50 last:border-0">
                  <div>
                    <p className="text-sm font-medium" style={{ color: '#0F172A' }}>
                      {item.name ?? item.productName}
                      {item.variantName ? <span className="text-gray-400 font-normal"> ({item.variantName})</span> : null}
                    </p>
                    <p className="text-xs text-gray-400">{item.quantity} × {fmt(item.unitPrice)}</p>
                  </div>
                  <p className="text-sm font-bold" style={{ color: '#0F172A' }}>{fmt(item.subtotal)}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Total + Payment */}
          <div className="rounded-control border p-4" style={{ backgroundColor: '#F0FDFA', borderColor: 'rgba(15,118,110,0.2)' }}>
            <div className="flex justify-between items-center mb-2">
              <span className="font-semibold text-gray-700">Total</span>
              <span className="text-2xl font-extrabold" style={{ color: '#0F766E' }}>{fmt(sale.totalAmount)}</span>
            </div>
            <div className="flex items-center gap-2 mt-2">
              {sale.paymentMethod === 'mpesa'
                ? <><Smartphone className="w-4 h-4" style={{ color: '#0F766E' }} /><span className="text-sm font-medium" style={{ color: '#0F766E' }}>M-Pesa</span></>
                : <><Banknote className="w-4 h-4 text-gray-500" /><span className="text-sm font-medium text-gray-600">Cash</span></>}
              {sale.mpesaReceiptNumber && (
                <span className="ml-auto text-xs font-mono text-gray-500">{sale.mpesaReceiptNumber}</span>
              )}
            </div>
          </div>

          <div className="flex gap-2">
            <button onClick={handlePrint} disabled={printing}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-control font-semibold text-sm border-2 transition-all disabled:opacity-60"
              style={{ color: '#0F766E', borderColor: '#0F766E' }}>
              <Printer className="w-4 h-4" /> {printing ? 'Opening…' : 'Print Receipt'}
            </button>
            {receiptUrl && (
              <a href={receiptUrl} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-control font-semibold text-sm border-2 transition-all"
                style={{ color: '#64748B', borderColor: '#E2E8F0' }}>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>

          {/* Owners hold every permission, so both are always available */}
          <RefundSaleSection sale={sale} canRefund />
          <VoidSaleSection sale={sale} canVoid />
        </div>
      </div>
    </Modal>
  );
}

// ─── Receipt Success Modal ──────────────────────────────────────────────────
function ReceiptSuccessModal({ sale, shopName, shopConfig, onClose, onNewSale }: {
  sale: Sale; shopName: string;
  shopConfig: { phone?: string; currency?: string; thankYouNote?: string; logoUrl?: string; motto?: string };
  onClose: () => void; onNewSale: () => void;
}) {
  const fmt = useMoney();
  const receiptUrl = sale.receiptToken ? `${typeof window !== 'undefined' ? window.location.origin : ''}/r/${sale.receiptToken}` : null;
  const [printing, setPrinting] = useState(false);

  const handlePrint = () => {
    setPrinting(true);
    try {
      const html = buildReceiptHtml(sale, shopName, shopConfig.phone, shopConfig.currency, sale.staff?.name, shopConfig.thankYouNote, shopConfig.logoUrl, shopConfig.motto);
      printReceiptHtml(html);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <Modal isOpen onClose={onClose} size="sm">
      <div className="text-center">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg" style={{ background: 'linear-gradient(135deg, #15803D, #16A34A)' }}>
          <CheckCircle className="w-9 h-9 text-white" />
        </div>
        <h3 className="text-xl font-bold mb-1" style={{ color: '#0F172A' }}>Sale Complete!</h3>
        <p className="text-gray-500 text-sm mb-5">
          #{sale.invoiceNumber} · {fmt(sale.totalAmount)} · {saleMethodLabel(sale)}
        </p>
        {sale.mpesaReceiptNumber && (
          <div className="mb-5 px-5 py-3 rounded-control border" style={{ backgroundColor: '#DCFCE7', borderColor: 'rgba(21,128,61,0.2)' }}>
            <p className="text-xs font-semibold uppercase tracking-wide mb-1" style={{ color: '#15803D' }}>M-Pesa Reference</p>
            <p className="text-lg font-bold tracking-widest" style={{ color: '#15803D' }}>{sale.mpesaReceiptNumber}</p>
          </div>
        )}
        <div className="space-y-3">
          <button onClick={handlePrint} disabled={printing}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-control font-semibold text-sm border-2 disabled:opacity-60 transition-all"
            style={{ color: '#0F766E', borderColor: '#0F766E' }}>
            <Printer className="w-4 h-4" /> {printing ? 'Opening…' : 'Print Receipt'}
          </button>
          {receiptUrl && (
            <a href={receiptUrl} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-control font-semibold text-sm text-gray-500 hover:bg-gray-50 transition-colors">
              <Receipt className="w-4 h-4" /> View Digital Receipt <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button onClick={onNewSale} className="w-full flex items-center justify-center gap-2 py-3.5 rounded-control font-semibold text-white" style={{ backgroundColor: '#0F766E' }}>
            <ShoppingCart className="w-4 h-4" /> New Sale <ArrowRight className="w-4 h-4" />
          </button>
          <button onClick={onClose} className="w-full py-2 rounded-control font-semibold text-gray-400 hover:bg-gray-50 transition-colors text-sm">
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Main Page ──────────────────────────────────────────────────────────────
export default function SalesPage() {
  const [tab, setTab] = useState<Tab>('new');
  const fmt = useMoney();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { access, canTrade } = useSubscription();
  const shopName = user?.shop?.name ?? 'DuQana';

  const { shop: shopData, refetch: refetchShop } = useShop({ live: tab === 'new' });
  const preloadedLogoUrl = usePreloadedLogo(shopData?.logoUrl);
  const shopConfig = {
    phone: shopData?.phone,
    currency: shopData?.currency,
    thankYouNote: shopData?.receiptThankYouNote,
    logoUrl: preloadedLogoUrl,
    motto: shopData?.motto,
  };
  // Bounds for the sales date-range filter — sales can't predate the shop
  // or land in the future.
  const shopCreatedDate = shopData?.createdAt ? String(shopData.createdAt).slice(0, 10) : undefined;
  const todayDate = new Date().toISOString().slice(0, 10);

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>(CASH_METHOD_KEY);
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [quantityModalProduct, setQuantityModalProduct] = useState<Product | null>(null);
  const [mpesaModalOpen, setMpesaModalOpen] = useState(false);
  const [showStockConfirm, setShowStockConfirm] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  // History filters
  const [payFilter, setPayFilter] = useState<PayFilter>('all');
  const [historySearch, setHistorySearch] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  // M-Pesa phone handling
  const handlePhoneDigits = (digits: string) => {
    const clean = digits.replace(/\D/g, '').slice(0, 9);
    setPhoneDigits(clean);
    setCustomerPhone(clean ? `+254${clean}` : '');
  };
  const isValidPhone = /^\+254[17]\d{8}$/.test(customerPhone);

  // Queries
  const [productsPage, setProductsPage] = useState(1);
  // Reset products page when search changes
  useMemo(() => { setProductsPage(1); }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: productsRaw, isLoading: productsLoading } = useQuery({
    queryKey: ['products-sale', search, productsPage],
    queryFn: async () => {
      const res = await api.get('/products', { params: { search: search || undefined, limit: 10, page: productsPage } });
      return res.data as { data: Product[]; pagination: { page: number; limit: number; total: number; pages: number } };
    },
  });

  const { data: statsData } = useQuery({
    queryKey: ['sales-stats'],
    queryFn: async () => {
      const res = await api.get('/sales/stats');
      return res.data.data as SalesStats;
    },
  });

  const [salesPage, setSalesPage] = useState(1);

  const salesParams = useMemo(() => {
    setSalesPage(1);
    return {
      paymentMethod: payFilter !== 'all' ? payFilter : undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };
  }, [payFilter, startDate, endDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const { data: salesRaw, isLoading: salesLoading, refetch: refetchSales } = useQuery({
    queryKey: ['sales-history', salesParams, salesPage],
    queryFn: async () => {
      const res = await api.get('/sales', { params: { ...salesParams, page: salesPage, limit: 10 } });
      return res.data as { data: Sale[]; pagination: { page: number; limit: number; total: number; pages: number } };
    },
    enabled: tab === 'history',
  });

  const { data: paymentStatus } = useQuery({
    queryKey: ['payment-status'],
    queryFn: async () => {
      const res = await api.get('/payment-config/status');
      return res.data.data?.mpesa;
    },
  });
  const mpesaEnabled = paymentStatus?.isConfigured ?? false;

  // The shop's own till buttons; falls back to Cash + M-PESA for shops that
  // never opened the setting, so nobody is left without a way to sell.
  const saleMethods = useMemo(() => resolveSaleMethods(shopData?.paymentMethods), [shopData]);

  // If the selected button is removed or switched off, fall back to the first.
  useEffect(() => {
    if (!saleMethods.some((m) => m.key === paymentMethod)) {
      setPaymentMethod(saleMethods[0]?.key ?? '');
    }
  }, [saleMethods, paymentMethod]);

  // Sale mutation
  const createSaleMutation = useMutation({
    mutationFn: async (data: { items: object[]; paymentMethod: string; mpesaTransactionId?: string }) => {
      const res = await api.post('/sales', data);
      return res.data.data as Sale;
    },
    onSuccess: (sale) => {
      setCart([]);
      setCustomerPhone('');
      setPhoneDigits('');
      setCompletedSale(sale);
      queryClient.invalidateQueries({ queryKey: ['sales-stats'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['owner-dashboard'] });
    },
    onError: (err: unknown) => {
      // The sale was correctly rejected server-side — it can never land in
      // the DB with a method the shop no longer accepts. Refetch right away
      // so the button is gone from the till immediately, rather than waiting
      // for the next 30s poll or a window-focus refetch.
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'PAYMENT_METHOD_UNAVAILABLE') refetchShop();
    },
  });

  // Cart actions
  const addToCart = (product: Product) => {
    if (product.productType === 'configurable' && !product.variants?.length) return;
    setQuantityModalProduct(product);
  };

  const confirmAdd = (qty: number, unitPrice: number, variantId?: string, variantName?: string) => {
    setCart((prev) => {
      const key = `${quantityModalProduct!._id}:${variantId ?? ''}`;
      const existing = prev.find((e) => cartKey(e) === key);
      if (existing) {
        // Selling past what's on hand is allowed — this only keeps the
        // quantity step-aligned, it no longer caps it to stock.
        const product = quantityModalProduct!;
        const step = stepFor(product.productType);
        return prev.map((e) =>
          cartKey(e) === key ? { ...e, qty: clampQty(e.qty + qty, step, Infinity) } : e
        );
      }
      return [...prev, { product: quantityModalProduct!, qty, unitPrice, variantId, variantName }];
    });
    setQuantityModalProduct(null);
  };

  /** Units of a product already in the basket, so the modal can cap itself. */
  const inCart = (productId: string) => (variantId?: string) =>
    cart.find((e) => cartKey(e) === `${productId}:${variantId ?? ''}`)?.qty ?? 0;

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev.flatMap((e) => {
        if (cartKey(e) !== key) return [e];
        const step = stepFor(e.product.productType);
        // Stepping below one unit removes the line — a basket holding 0.1 of
        // a loaf of bread is not something anyone meant.
        const next = e.qty + delta;
        if (next < step) return [];
        // No upper bound — selling past what's on the shelf is allowed.
        return [{ ...e, qty: clampQty(next, step, Infinity) }];
      })
    );
  };

  const removeFromCart = (key: string) => setCart((prev) => prev.filter((e) => cartKey(e) !== key));

  const totalAmount = cart.reduce((s, e) => s + e.unitPrice * e.qty, 0);
  const buildItems = () => cart.map((e) => ({
    productId: e.product._id, quantity: e.qty,
    ...(e.unitPrice !== e.product.sellingPrice ? { unitPrice: e.unitPrice } : {}),
    ...(e.variantId ? { variantId: e.variantId } : {}),
  }));

  // Cart lines that would take a product/variant below zero stock.
  const negativeStockLines = useMemo(
    () => cart.filter((e) => negativeStockAfter(e.product, e.variantId, e.qty) !== null),
    [cart]
  );

  const proceedCheckout = () => {
    if (!saleMethods.some(method => method.key === paymentMethod)) return;
    setShowStockConfirm(false);
    // STK Push is the only flow with a precondition, and only where the shop
    // has connected M-Pesa Business. Everything else records and prints.
    if (paymentMethod === MPESA_METHOD_KEY && mpesaEnabled) {
      // Belt and braces — the checkout button is already disabled while the
      // number is invalid, and the field shows the reason inline.
      if (!isValidPhone) return;
      setMpesaModalOpen(true);
      return;
    }
    createSaleMutation.mutate({ items: buildItems(), paymentMethod });
  };

  const handleCheckout = () => {
    if (!canTrade) return;
    if (cart.length === 0) return;
    if (negativeStockLines.length > 0) {
      setShowStockConfirm(true);
      return;
    }
    proceedCheckout();
  };

  const handleMpesaSuccess = (transactionId: string) => {
    setMpesaModalOpen(false);
    createSaleMutation.mutate({ items: buildItems(), paymentMethod: 'mpesa', mpesaTransactionId: transactionId });
  };

  const productsData = productsRaw?.data ?? [];
  const productsTotalPages = productsRaw?.pagination?.pages ?? 1;
  const salesData = salesRaw?.data ?? [];
  const salesTotalPages = salesRaw?.pagination?.pages ?? 1;

  // History filtering
  const filteredSales = useMemo(() => {
    if (!historySearch) return salesData;
    const q = historySearch.toLowerCase();
    return salesData.filter((s) => s.invoiceNumber.toLowerCase().includes(q) || s.staff?.name?.toLowerCase().includes(q));
  }, [salesData, historySearch]);

  const stats = statsData;
  const pctChange = stats?.percentageChange ?? 0;

  const salesColumns: Column<Sale>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice',
      render: (sale) => (
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs text-gray-500">#{sale.invoiceNumber}</span>
          <SaleStatusBadge status={sale.status} />
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date & Time',
      render: (sale) => (
        <>
          <p className="text-gray-700">{format(new Date(sale.createdAt), 'dd MMM yyyy')}</p>
          <p className="text-xs text-gray-400">{format(new Date(sale.createdAt), 'HH:mm')}</p>
        </>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      className: 'text-gray-600 max-w-36',
      render: (sale) => (
        <>
          <p className="truncate">{sale.items[0]?.name ?? sale.items[0]?.productName ?? '-'}</p>
          {sale.items.length > 1 && <p className="text-xs text-gray-400">+{sale.items.length - 1} more</p>}
        </>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Amount',
      className: 'font-bold tabular-nums',
      render: (sale) => <span style={{ color: '#0F766E' }}>{fmt(sale.totalAmount)}</span>,
    },
    {
      key: 'paymentMethod',
      header: 'Payment',
      render: (sale) => (
        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold ${sale.paymentMethod === 'mpesa' ? 'bg-[#F0FDFA] text-[#0F766E]' : 'bg-gray-100 text-gray-600'}`}>
          {sale.paymentMethod === 'mpesa' ? <Smartphone className="w-3 h-3" /> : <Banknote className="w-3 h-3" />}
          {saleMethodLabel(sale)}
        </span>
      ),
    },
    { key: 'staff', header: 'Staff', className: 'text-gray-600', render: (sale) => sale.staff?.name ?? '-' },
    {
      key: 'chevron',
      header: '',
      render: () => <ArrowRight className="w-4 h-4 text-gray-300" />,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Page header */}
      <div>
        <h1 className="text-2xl font-extrabold" style={{ color: '#0F172A' }}>Sales</h1>
        <p className="text-sm text-gray-500 mt-0.5">Track, analyze and manage all your sales</p>
      </div>

      {/* Stats hero card */}
      {stats && (
        <div className="rounded-card p-5 text-white relative overflow-hidden shadow-lg" style={{ background: 'linear-gradient(135deg, #0A2318, #0D4A38, #0F766E)' }}>
          <div className="absolute top-0 right-0 w-48 h-48 rounded-full opacity-10" style={{ background: 'radial-gradient(circle, #14B8A6, transparent)', transform: 'translate(30%, -30%)' }} />
          <div className="flex items-start justify-between relative z-10">
            <div>
              <p className="text-white/60 text-xs mb-1">Total Sales (This Month)</p>
              <p className="text-3xl font-extrabold tracking-tight">{fmt(stats.totalSales)}</p>
              <div className="inline-flex items-center gap-1 mt-2 px-2.5 py-1 rounded-full text-xs font-semibold"
                style={{ backgroundColor: pctChange >= 0 ? 'rgba(74,222,128,0.18)' : 'rgba(239,68,68,0.18)', color: pctChange >= 0 ? '#4ADE80' : '#F87171' }}>
                {pctChange >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                {Math.abs(pctChange)}% vs last month
              </div>
            </div>
            <div className="text-center">
              <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center mx-auto mb-1">
                <Receipt className="w-4 h-4 text-white" />
              </div>
              <p className="text-white/60 text-xs">Transactions</p>
              <p className="text-xl font-bold">{stats.transactionCount}</p>
            </div>
          </div>
          <div className="grid grid-cols-4 gap-3 mt-5">
            {[
              { label: 'Cash', value: fmt(stats.cashTotal), pct: stats.totalSales > 0 ? `${Math.round((stats.cashTotal / stats.totalSales) * 100)}%` : '-' },
              { label: 'M-Pesa', value: fmt(stats.mpesaTotal), pct: stats.totalSales > 0 ? `${Math.round((stats.mpesaTotal / stats.totalSales) * 100)}%` : '-' },
              { label: 'Avg. Sale', value: fmt(stats.avgSale), pct: undefined },
              { label: 'Cash Tx', value: stats.cashCount.toString(), pct: undefined },
            ].map((s) => (
              <div key={s.label} className="rounded-xl bg-white/10 p-3">
                <p className="text-white/60 text-xs mb-1">{s.label}</p>
                <p className="text-white font-bold text-sm">{s.value}</p>
                {s.pct && <p className="text-white/50 text-xs mt-0.5">{s.pct}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 bg-gray-100 rounded-control p-1 w-fit">
        {([['new', 'New Sale', ShoppingCart], ['history', 'Sales History', History]] as const).map(([t, label, Icon]) => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all ${tab === t ? 'bg-white shadow-sm' : 'text-gray-500 hover:text-gray-700'}`}
            style={tab === t ? { color: '#0F766E' } : {}}>
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </div>

      {/* ─── NEW SALE ─────────────────────────────────────────────── */}
      {tab === 'new' && (
        <div className="grid xl:grid-cols-5 gap-5">
          {/* Product Browser */}
          <div className="xl:col-span-3 space-y-4">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products…"
                className="w-full pl-10 pr-4 py-3 rounded-control border border-gray-200 text-sm bg-white outline-none focus:ring-2 focus:ring-teal-200 transition-all" />
            </div>

            {productsLoading ? (
              <div className="flex justify-center py-16"><Spinner size="lg" /></div>
            ) : productsData?.length === 0 ? (
              <div className="text-center py-16 text-gray-400">
                <Package className="w-12 h-12 mx-auto mb-3 text-gray-200" />
                <p className="font-medium">No products found</p>
                <p className="text-sm mt-1">Try a different search term</p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {productsData?.map((p) => {
                    // "outOfStock"/"lowStock" are informational only —
                    // selling past what's on hand is allowed, so the card
                    // stays clickable either way.
                    const outOfStock = p.trackInventory && p.productType !== 'bundle' && p.quantity <= 0;
                    const lowStock = p.trackInventory && !outOfStock && p.quantity <= p.lowStockAlert;
                    return (
                      <button key={p._id} onClick={() => addToCart(p)}
                        className={`bg-white rounded-control border text-left p-4 transition-all ${outOfStock ? 'border-gray-100' : 'hover:border-[#0F766E] hover:shadow-sm active:scale-95 border-gray-100'}`}>
                        <div className="w-9 h-9 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: '#F0FDFA' }}>
                          <Package className="w-4 h-4" style={{ color: '#0F766E' }} />
                        </div>
                        <p className="text-sm font-semibold leading-tight mb-1 line-clamp-2" style={{ color: '#0F172A' }}>{p.name}</p>
                        <p className="text-base font-bold" style={{ color: '#0F766E' }}>{fmt(p.sellingPrice)}</p>
                        {p.trackInventory && p.productType !== 'bundle' && (
                          <p className={`text-xs mt-1 font-medium ${outOfStock ? 'text-red-500' : lowStock ? 'text-amber-500' : 'text-gray-400'}`}>
                            {outOfStock ? 'Out of stock' : `${p.quantity} ${p.unitOfMeasure} left${lowStock ? ' ⚠' : ''}`}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
                {productsTotalPages > 1 && (
                  <div className="flex items-center justify-center gap-4 pt-3">
                    <button onClick={() => setProductsPage((p) => Math.max(1, p - 1))} disabled={productsPage <= 1} className="w-8 h-8 rounded-full border border-[#0F766E] flex items-center justify-center text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-30 disabled:border-gray-200 disabled:text-gray-300 transition-all">‹</button>
                    <span className="text-xs font-semibold text-gray-500">Page {productsPage} of {productsTotalPages}</span>
                    <button onClick={() => setProductsPage((p) => Math.min(productsTotalPages, p + 1))} disabled={productsPage >= productsTotalPages} className="w-8 h-8 rounded-full border border-[#0F766E] flex items-center justify-center text-[#0F766E] hover:bg-[#F0FDFA] disabled:opacity-30 disabled:border-gray-200 disabled:text-gray-300 transition-all">›</button>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Cart — desktop */}
          <div className="xl:col-span-2">
            <div className="bg-white rounded-card border border-gray-200 shadow-elevation-1 sticky top-4">
              <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4" style={{ color: '#0F766E' }} />
                  <span className="font-bold" style={{ color: '#0F172A' }}>Current Sale</span>
                </div>
                {cart.length > 0 && (
                  <span className="text-xs font-semibold px-2 py-0.5 rounded-full text-white" style={{ backgroundColor: '#0F766E' }}>
                    {cart.reduce((s, e) => s + e.qty, 0)} items
                  </span>
                )}
              </div>

              {cart.length === 0 ? (
                <div className="py-12 text-center text-gray-400">
                  <ShoppingCart className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                  <p className="text-sm font-medium">Cart is empty</p>
                  <p className="text-xs mt-1">Click products to add them</p>
                </div>
              ) : (
                <div className="max-h-64 overflow-y-auto divide-y divide-gray-50">
                  {cart.map((entry) => (
                    <div key={cartKey(entry)} className="flex items-center gap-3 px-5 py-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate" style={{ color: '#0F172A' }}>
                          {entry.product.name}{entry.variantName ? ` (${entry.variantName})` : ''}
                        </p>
                        <p className="text-xs" style={{ color: '#0F766E' }}>{fmt(entry.unitPrice)} each</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => updateQty(cartKey(entry), -1)}
                          className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center hover:bg-gray-50 text-gray-600 transition-colors">
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold" style={{ color: '#0F172A' }}>{entry.qty}</span>
                        <button onClick={() => updateQty(cartKey(entry), 1)}
                          className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center hover:bg-gray-50 text-gray-600 transition-colors">
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <div className="text-right min-w-[52px]">
                        <p className="text-sm font-bold" style={{ color: '#0F172A' }}>{fmt(entry.unitPrice * entry.qty)}</p>
                      </div>
                      <button onClick={() => removeFromCart(cartKey(entry))} className="text-gray-300 hover:text-red-400 transition-colors">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {cart.length > 0 && (
                <div className="px-5 py-4 border-t border-gray-100 space-y-4">
                  {/* Total */}
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-gray-700">Total</span>
                    <span className="text-2xl font-extrabold" style={{ color: '#0F766E' }}>{fmt(totalAmount)}</span>
                  </div>

                  {/* Payment method */}
                  <div className="grid grid-cols-2 gap-2">
                    {saleMethods.map((method) => {
                      const Icon = methodIcon(method);
                      return (
                        <button key={method.key} onClick={() => setPaymentMethod(method.key)}
                          className={`flex items-center justify-center gap-2 py-2.5 rounded-control border-2 text-sm font-semibold transition-all ${paymentMethod === method.key ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-gray-200 text-gray-500 hover:border-gray-300'}`}>
                          <Icon className="w-4 h-4" /> {method.label}
                        </button>
                      );
                    })}
                  </div>

                  {/* Phone number for STK Push, which needs credentials.
                      Unconfigured M-Pesa is just another button. */}
                  {paymentMethod === MPESA_METHOD_KEY && mpesaEnabled && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">Customer Phone Number</label>
                      <div className="flex rounded-control border overflow-hidden" style={{ borderColor: phoneDigits && !isValidPhone ? '#ef4444' : '#e2e8f0' }}>
                        <div className="flex items-center gap-1.5 px-3 py-2.5 bg-gray-50 border-r border-gray-200 text-sm font-semibold text-gray-700 flex-shrink-0">
                          🇰🇪 +254
                        </div>
                        <input type="tel" value={phoneDigits} onChange={(e) => handlePhoneDigits(e.target.value)}
                          placeholder="712 345 678" maxLength={9}
                          className="flex-1 px-3 py-2.5 text-sm bg-white outline-none tracking-widest" style={{ color: '#0F172A' }} />
                      </div>
                      {phoneDigits && !isValidPhone && (
                        <p className="text-xs text-red-500 mt-1">Enter a valid number starting with 7 or 1 (9 digits)</p>
                      )}
                    </div>
                  )}

                  {createSaleMutation.error && (
                    <div className="p-3 rounded-control bg-red-50 border border-red-200 text-xs text-red-700">
                      {(createSaleMutation.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Sale failed. Try again.'}
                    </div>
                  )}

                    {!canTrade && <p role="status" className="text-sm text-amber-800">{access ? 'Renew the subscription to resume checkout.' : 'Checking the shop subscription…'}</p>}
                  <button onClick={handleCheckout}
                    disabled={!canTrade || !shopData || !saleMethods.some(method => method.key === paymentMethod) || createSaleMutation.isPending || (paymentMethod === MPESA_METHOD_KEY && mpesaEnabled && !isValidPhone)}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-control font-semibold text-white transition-all disabled:opacity-60"
                    style={{ backgroundColor: '#0F766E' }}>
                    {createSaleMutation.isPending
                      ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processing...</>
                      : paymentMethod === MPESA_METHOD_KEY && mpesaEnabled
                      ? <><Smartphone className="w-4 h-4" /> Send M-Pesa Request ({fmt(totalAmount)})</>
                      : <><CheckCircle className="w-4 h-4" /> Complete Sale ({fmt(totalAmount)})</>}
                  </button>

                  <button onClick={() => setCart([])} className="w-full text-xs text-gray-400 hover:text-red-400 transition-colors py-1">
                    Clear cart
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── SALES HISTORY ────────────────────────────────────────── */}
      {tab === 'history' && (
        <div className="space-y-4">
          {/* Filters row */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-48">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input value={historySearch} onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search invoice # or cashier…"
                className="w-full pl-10 pr-4 py-2.5 rounded-control border border-gray-200 text-sm bg-white outline-none focus:ring-2 focus:ring-teal-200" />
            </div>
            <button onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-control border border-gray-200 bg-white text-sm font-medium text-gray-600 hover:border-[#0F766E] transition-colors">
              <Filter className="w-4 h-4" /> Filters
              <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
            </button>
            <button onClick={() => refetchSales()} className="p-2.5 rounded-control border border-gray-200 bg-white text-gray-500 hover:text-[#0F766E] transition-colors">
              <Search className="w-4 h-4" />
            </button>
          </div>

          {/* Expanded filters */}
          {showFilters && (
            <div className="bg-white rounded-control border border-gray-100 p-4 grid sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">From Date</label>
                <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                  min={shopCreatedDate} max={todayDate}
                  className="w-full px-3 py-2.5 rounded-control border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-teal-200" />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">To Date</label>
                <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                  min={shopCreatedDate} max={todayDate}
                  className="w-full px-3 py-2.5 rounded-control border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-teal-200" />
              </div>
              {(startDate || endDate) && (
                <button onClick={() => { setStartDate(''); setEndDate(''); }} className="text-xs text-red-400 hover:text-red-600 sm:col-span-2 text-left">Clear dates</button>
              )}
            </div>
          )}

          {/* Payment filter pills */}
          <div className="flex gap-2 flex-wrap">
            {/* Filters follow the shop's own buttons, so an Airtel or bank
                sale is actually findable in history. */}
            {([['all', 'All Sales'] as [string, string]]
              .concat(saleMethods.map((m) => [m.key, m.label] as [string, string]))
            ).map(([f, label]) => (
              <button key={f} onClick={() => setPayFilter(f)}
                className={`px-4 py-2 rounded-full text-sm font-semibold border transition-all ${payFilter === f ? 'border-[#0F766E] bg-[#0F766E] text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-[#0F766E]'}`}>
                {label}
              </button>
            ))}
          </div>

          {/* Sales table */}
          <div className="bg-white rounded-card border border-gray-100 shadow-elevation-1 overflow-hidden">
            <Table<Sale>
              columns={salesColumns}
              data={filteredSales}
              keyExtractor={(sale) => sale._id}
              loading={salesLoading}
              onRowClick={setSelectedSale}
              emptyState={(
                <TableEmptyState
                  kind={startDate || endDate || payFilter !== 'all' ? 'filtered' : 'first-use'}
                  title={startDate || endDate || payFilter !== 'all' ? 'No sales match these filters.' : 'No sales recorded yet.'}
                  detail={startDate || endDate || payFilter !== 'all' ? 'Try a different date range or payment method.' : 'Sales recorded at checkout will appear here.'}
                />
              )}
            />
            {salesTotalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-gray-50">
                <Button variant="outline" size="sm" disabled={salesPage <= 1} onClick={() => setSalesPage((p) => Math.max(1, p - 1))}>← Previous</Button>
                <span className="text-xs font-semibold text-gray-500">Page {salesPage} of {salesTotalPages}</span>
                <Button variant="outline" size="sm" disabled={salesPage >= salesTotalPages} onClick={() => setSalesPage((p) => Math.min(salesTotalPages, p + 1))}>Next →</Button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── Modals ──────────────────────────────────────────────── */}
      {quantityModalProduct && (
        <QuantityModal product={quantityModalProduct} inCart={inCart(quantityModalProduct._id)} onConfirm={confirmAdd} onClose={() => setQuantityModalProduct(null)} />
      )}

      <Modal isOpen={showStockConfirm} onClose={() => setShowStockConfirm(false)} title="Stock Will Go Negative" size="sm">
        <div className="space-y-3">
          <div className="space-y-2 text-sm text-gray-600">
            {negativeStockLines.map((e) => {
              const variant = e.variantId ? e.product.variants?.find((v) => v._id === e.variantId) : undefined;
              const name = variant ? `${e.product.name} (${variant.name})` : e.product.name;
              const available = variant ? variant.quantity : e.product.quantity;
              return (
                <p key={cartKey(e)}>
                  <span className="font-semibold" style={{ color: '#0F172A' }}>{name}</span>: selling {e.qty}, only {available} in stock
                </p>
              );
            })}
          </div>
          <p className="text-sm text-gray-500">Continue with this sale? The shop owner will be notified.</p>
          <div className="flex gap-2 pt-2">
            <Button variant="outline" onClick={() => setShowStockConfirm(false)} className="flex-1">Cancel</Button>
            <Button variant="danger" onClick={proceedCheckout} className="flex-1">Continue Anyway</Button>
          </div>
        </div>
      </Modal>

      <MpesaPaymentModal
        open={mpesaModalOpen}
        phoneNumber={customerPhone}
        amount={totalAmount}
        onSuccess={handleMpesaSuccess}
        onCancel={() => setMpesaModalOpen(false)}
      />

      {completedSale && (
        <ReceiptSuccessModal
          sale={completedSale}
          shopName={shopName}
          shopConfig={shopConfig}
          onClose={() => setCompletedSale(null)}
          onNewSale={() => { setCompletedSale(null); setTab('new'); }}
        />
      )}

      {selectedSale && (
        <SaleDetailModal sale={selectedSale} shopName={shopName} shopConfig={shopConfig} onClose={() => setSelectedSale(null)} />
      )}
    </div>
  );
}
