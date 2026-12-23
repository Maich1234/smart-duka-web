'use client';
import { useSubscription } from '@/hooks/useSubscription';

import { useState, useMemo, useEffect, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Search, ShoppingCart, Banknote, Smartphone, Trash2, Plus, Minus,
  Package, CheckCircle, ArrowRight, Receipt, ExternalLink, Printer,
} from 'lucide-react';
import { format } from 'date-fns';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useShop } from '@/hooks/useShop';
import { usePreloadedLogo } from '@/hooks/useLogoPreload';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';
import MpesaPaymentModal from '@/components/payments/MpesaPaymentModal';
import {
  CASH_METHOD_KEY, MPESA_METHOD_KEY, CREDIT_METHOD_KEY, methodIcon, resolveSaleMethods, saleMethodLabel,
} from '@/lib/paymentMethods';
import RefundSaleSection, { SaleStatusBadge, type RefundInfo } from '@/components/sales/RefundSaleSection';
import VoidSaleSection from '@/components/sales/VoidSaleSection';
import ShiftGate from '@/components/shifts/ShiftGate';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import Spinner from '@/components/ui/Spinner';
import Table, { type Column } from '@/components/ui/Table';
import { buildReceiptHtml, printReceiptHtml } from '@/utils/receiptHtml';
import { useMoney } from '@/lib/money';
import { availableToAdd, clampQty, stepFor, negativeStockAfter } from '@/lib/stock';
import { saleLinePreview, type Promotion } from '@/lib/salePricing';
import CustomerPicker from '@/components/quotations/CustomerPicker';
import type { Customer } from '@/services/customers';
import { parsePendingCreditSale, mayRetryCreditSale, type CreditAttempt } from '@/lib/pendingCreditSale';

type ProductType = 'standard' | 'variable' | 'weighted' | 'refillable' | 'service' | 'bundle' | 'configurable';
interface Product {
  _id: string; name: string; sellingPrice: number; quantity: number;
  unitOfMeasure: string; productType: ProductType; trackInventory: boolean;
  lowStockAlert: number; minPrice?: number; maxPrice?: number; allowPriceOverride?: boolean;
  variants?: { _id: string; name: string; sellingPrice: number; quantity: number }[];
  promotions?: Promotion[];
}
interface CartEntry { product: Product; qty: number; unitPrice: number; variantId?: string; variantName?: string; }
interface SaleItem { name?: string; productName?: string; quantity: number; unitPrice: number; subtotal: number; variantName?: string; }
interface Sale {
  _id: string; invoiceNumber: string; totalAmount: number; paymentMethod: string; paymentMethodLabel?: string; createdAt: string;
  items: SaleItem[]; receiptToken?: string; mpesaReceiptNumber?: string;
  status?: 'completed' | 'voided' | 'refund_pending' | 'refunded'; refund?: RefundInfo;
}


const cartKey = (e: CartEntry) => `${e.product._id}:${e.variantId ?? ''}`;

// ─── Quantity Modal ─────────────────────────────────────────────────────────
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
  const canOverride = product.productType === 'variable' || (product.productType === 'service' && product.allowPriceOverride);
  return (
    <Modal isOpen onClose={onClose} size="sm">
      <>
        <h3 className="font-bold text-lg mb-1" style={{ color: '#0F172A' }}>Add to Cart</h3>
        <p className="text-sm text-gray-500 mb-4">{product.name}</p>
        {product.productType === 'configurable' && product.variants && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Variant</label>
            <div className="flex flex-wrap gap-2">
              {product.variants.map((v) => (
                <button key={v._id} onClick={() => setVariantId(v._id)}
                  className={`px-3 py-1.5 rounded-lg border text-sm font-medium transition-all ${variantId === v._id ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-gray-200 text-gray-600'}`}>
                  {v.name} ({fmt(v.sellingPrice)})
                </button>
              ))}
            </div>
          </div>
        )}
        {canOverride && (
          <div className="mb-4">
            <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">Price</label>
            <input type="number" value={price} onChange={(e) => setPrice(Number(e.target.value))} min={product.minPrice ?? 0}
              className="w-full px-3 py-2.5 rounded-control border border-gray-200 text-sm outline-none focus:ring-2 focus:ring-teal-200" />
          </div>
        )}
        <div className="mb-6">
          <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">Quantity{isWeighted ? ` (${product.unitOfMeasure})` : ''}</label>
          <div className="flex items-center gap-3">
            <button onClick={() => setQtyText(String(clampQty((parseFloat(qtyText) || step) - step, step, Infinity)))}
              className="w-10 h-10 rounded-control border border-gray-200 flex items-center justify-center hover:bg-gray-50">
              <Minus className="w-4 h-4 text-gray-600" />
            </button>
            <input type="number" value={qtyText} onChange={(e) => setQtyText(e.target.value)}
              step={step} min={step}
              className="flex-1 text-center text-xl font-bold py-2.5 rounded-control border border-gray-200 outline-none focus:ring-2 focus:ring-teal-200" />
            <button onClick={() => setQtyText(String(clampQty((parseFloat(qtyText) || 0) + step, step, Infinity)))}
              className="w-10 h-10 rounded-control border border-gray-200 flex items-center justify-center hover:bg-gray-50 disabled:opacity-40">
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
          className="w-full py-3 rounded-control font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed" style={{ backgroundColor: '#0F766E' }}>
          Add to Cart
        </button>
      </>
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
      const html = buildReceiptHtml(sale, shopName, shopConfig.phone, shopConfig.currency, undefined, shopConfig.thankYouNote, shopConfig.logoUrl, shopConfig.motto);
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
              className="flex items-center justify-center gap-2 w-full py-2.5 rounded-control text-sm font-semibold text-gray-500 hover:bg-gray-50 transition-colors">
              <Receipt className="w-4 h-4" /> View Digital Receipt <ExternalLink className="w-3 h-3" />
            </a>
          )}
          <button onClick={onNewSale} className="w-full flex items-center justify-center gap-2 py-3.5 rounded-control font-semibold text-white" style={{ backgroundColor: '#0F766E' }}>
            <ShoppingCart className="w-4 h-4" /> New Sale <ArrowRight className="w-4 h-4" />
          </button>
          <button onClick={onClose} className="w-full py-2 text-sm text-gray-400 hover:text-gray-600">Close</button>
        </div>
      </div>
    </Modal>
  );
}

// ─── Sale Detail Modal ──────────────────────────────────────────────────────
function SaleDetailModal({ sale, shopName, shopConfig, canRefund, canVoid, onClose }: {
  sale: Sale; shopName: string;
  shopConfig: { phone?: string; currency?: string; thankYouNote?: string; logoUrl?: string; motto?: string };
  canRefund: boolean;
  canVoid: boolean;
  onClose: () => void;
}) {
  const fmt = useMoney();
  const receiptUrl = sale.receiptToken ? `${typeof window !== 'undefined' ? window.location.origin : ''}/r/${sale.receiptToken}` : null;
  const [printing, setPrinting] = useState(false);

  const handlePrint = () => {
    setPrinting(true);
    try {
      const html = buildReceiptHtml(sale, shopName, shopConfig.phone, shopConfig.currency, undefined, shopConfig.thankYouNote, shopConfig.logoUrl, shopConfig.motto);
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
        <div className="p-5 border-b border-gray-100 sticky top-0 bg-white z-10">
          <h3 className="font-bold" style={{ color: '#0F172A' }}>Sale Details</h3>
          <p className="text-xs text-gray-500">#{sale.invoiceNumber}</p>
        </div>
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            {[
              { label: 'Date', value: format(new Date(sale.createdAt), 'dd MMM yyyy') },
              { label: 'Time', value: format(new Date(sale.createdAt), 'HH:mm') },
            ].map((m) => (
              <div key={m.label} className="bg-gray-50 rounded-control p-3 text-center">
                <p className="text-xs text-gray-400 mb-0.5">{m.label}</p>
                <p className="text-xs font-semibold" style={{ color: '#0F172A' }}>{m.value}</p>
              </div>
            ))}
          </div>
          <div>
            <div className="flex items-center gap-2 mb-3"><Package className="w-4 h-4" style={{ color: '#0F766E' }} /><p className="text-sm font-semibold" style={{ color: '#0F172A' }}>Items</p></div>
            <div className="space-y-2">
              {sale.items.map((item, i) => (
                <div key={i} className="flex justify-between items-center py-2.5 border-b border-gray-50 last:border-0">
                  <div>
                    <p className="text-sm font-medium" style={{ color: '#0F172A' }}>{item.name ?? item.productName}</p>
                    <p className="text-xs text-gray-400">{item.quantity} × {fmt(item.unitPrice)}</p>
                  </div>
                  <p className="text-sm font-bold" style={{ color: '#0F172A' }}>{fmt(item.subtotal)}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-control border p-4" style={{ backgroundColor: '#F0FDFA', borderColor: 'rgba(15,118,110,0.2)' }}>
            <div className="flex justify-between items-center">
              <span className="font-semibold text-gray-700">Total</span>
              <span className="text-2xl font-extrabold" style={{ color: '#0F766E' }}>{fmt(sale.totalAmount)}</span>
            </div>
            <div className="flex items-center gap-2 mt-2">
              {sale.paymentMethod === 'mpesa'
                ? <><Smartphone className="w-4 h-4" style={{ color: '#0F766E' }} /><span className="text-sm font-medium" style={{ color: '#0F766E' }}>M-Pesa</span></>
                : <><Banknote className="w-4 h-4 text-gray-500" /><span className="text-sm font-medium text-gray-600">Cash</span></>}
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handlePrint} disabled={printing}
              className="flex-1 flex items-center justify-center gap-2 py-3 rounded-control font-semibold text-sm border-2 disabled:opacity-60 transition-all"
              style={{ color: '#0F766E', borderColor: '#0F766E' }}>
              <Printer className="w-4 h-4" /> {printing ? 'Opening…' : 'Print Receipt'}
            </button>
            {receiptUrl && (
              <a href={receiptUrl} target="_blank" rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-4 py-3 rounded-control text-sm border-2 transition-all"
                style={{ color: '#64748B', borderColor: '#E2E8F0' }}>
                <ExternalLink className="w-4 h-4" />
              </a>
            )}
          </div>

          <RefundSaleSection sale={sale} canRefund={canRefund} />
          <VoidSaleSection sale={sale} canVoid={canVoid} />
        </div>
      </div>
    </Modal>
  );
}

// ─── Main Page ──────────────────────────────────────────────────────────────
export default function StaffSalesPage() {
  const fmt = useMoney();
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const { access, canTrade } = useSubscription();
  const shopName = user?.shop?.name ?? 'DuQana';
  // Owner-granted refund permissions ('refund_all_sales' covers own sales too;
  // this page only ever lists the viewer's own sales)
  const canRefund = hasAnyPermission(user, ['refund_own_sales', 'refund_all_sales']);
  const canVoid = hasPermission(user, 'void_sale');

  const { shop: shopData, refetch: refetchShop } = useShop({ live: true });
  const preloadedLogoUrl = usePreloadedLogo(shopData?.logoUrl);
  const shopConfig = {
    phone: shopData?.phone,
    currency: shopData?.currency,
    thankYouNote: shopData?.receiptThankYouNote,
    logoUrl: preloadedLogoUrl,
    motto: shopData?.motto,
  };

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>(CASH_METHOD_KEY);
  const [creditCustomer, setCreditCustomer] = useState<Customer | null>(null);
  const [creditAttempt, setCreditAttempt] = useState<CreditAttempt | null>(null);
  const [creditStorageError, setCreditStorageError] = useState(false);
  const [creditStorageReady, setCreditStorageReady] = useState(false);
  const [creditNotice, setCreditNotice] = useState('');
  const creditSubmissionLock = useRef(false);
  const storageKey = user ? `duqana-credit-sale:${user.shop._id}:${user._id}` : '';
  useEffect(() => {
    setCreditStorageReady(false);
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        setCreditAttempt(parsePendingCreditSale(raw));
      } else setCreditAttempt(null);
      setCreditStorageError(false);
    } catch { setCreditStorageError(true); }
    setCreditStorageReady(true);
  }, [storageKey]);
  useEffect(() => {
    const syncPending = (event: StorageEvent) => {
      if (event.key !== storageKey && event.key !== null) return;
      try {
        const raw = localStorage.getItem(storageKey);
        setCreditAttempt(raw ? parsePendingCreditSale(raw) : null);
      } catch { setCreditStorageError(true); }
    };
    window.addEventListener('storage', syncPending);
    return () => window.removeEventListener('storage', syncPending);
  }, [storageKey]);
  const [customerPhone, setCustomerPhone] = useState('');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [quantityModalProduct, setQuantityModalProduct] = useState<Product | null>(null);
  const [mpesaModalOpen, setMpesaModalOpen] = useState(false);
  const [showStockConfirm, setShowStockConfirm] = useState(false);
  const [completedSale, setCompletedSale] = useState<Sale | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);

  const handlePhoneDigits = (digits: string) => {
    const clean = digits.replace(/\D/g, '').slice(0, 9);
    setPhoneDigits(clean);
    setCustomerPhone(clean ? `+254${clean}` : '');
  };
  const isValidPhone = /^\+254[17]\d{8}$/.test(customerPhone);

  const [productsPage, setProductsPage] = useState(1);
  const [salesPage, setSalesPage] = useState(1);

  const { data: productsRaw, isLoading: productsLoading } = useQuery({
    queryKey: ['products-sale', search, productsPage],
    queryFn: async () => {
      const res = await api.get('/products', { params: { search: search || undefined, limit: 10, page: productsPage } });
      return res.data as { data: Product[]; pagination: { page: number; limit: number; total: number; pages: number } };
    },
  });

  const { data: mySalesRaw } = useQuery({
    queryKey: ['my-sales', salesPage],
    queryFn: async () => {
      const res = await api.get('/sales/me', { params: { page: salesPage, limit: 10 } });
      return res.data as { data: Sale[]; pagination: { page: number; limit: number; total: number; pages: number } };
    },
  });

  const { data: paymentStatus } = useQuery({
    queryKey: ['payment-status'],
    queryFn: async () => { const res = await api.get('/payment-config/status'); return res.data.data?.mpesa; },
  });
  const mpesaEnabled = paymentStatus?.isConfigured ?? false;

  // The shop's own till buttons; falls back to Cash + M-PESA for shops that
  // never opened the setting, so nobody is left without a way to sell.
  const creditEnabled = shopData?.creditSettings?.enabled ?? false;
  const saleMethods = useMemo(() => resolveSaleMethods(shopData?.paymentMethods, { enabled: creditEnabled, permitted: hasPermission(user, 'make_credit_sale') && shopData?.capabilities?.guardedCreditSale === true }), [shopData, creditEnabled, user]);

  // If the selected button is removed or switched off, fall back to the first.
  useEffect(() => {
    if (!saleMethods.some((m) => m.key === paymentMethod)) {
      setPaymentMethod(saleMethods[0]?.key ?? '');
    }
  }, [saleMethods, paymentMethod]);

  // Till buttons are owner-edited from another device, and useShop()'s
  // 5-minute staleTime means this page wouldn't otherwise notice a removal
  // until the next window-focus refetch. Poll while this screen (a cashier's
  // whole shift) is mounted so a removed method disappears from the till
  // without needing a tab switch.
  useEffect(() => {
    const id = setInterval(() => refetchShop(), 30_000);
    return () => clearInterval(id);
  }, [refetchShop]);

  const createSaleMutation = useMutation({
    mutationFn: async (variables: { data: { items: object[]; paymentMethod: string; mpesaTransactionId?: string; customerId?: string; requireCreditBooking?: boolean }; key?: string }) => {
      const { data } = variables;
      if (!variables.key) {
        if (!crypto.randomUUID || !storageKey) throw new Error('Secure sale recovery is unavailable.');
        const existing = localStorage.getItem(storageKey);
        if (existing) { setCreditAttempt(parsePendingCreditSale(existing)); throw new Error('Resolve the pending sale first.'); }
        variables.key = crypto.randomUUID();
        const attempt: CreditAttempt = { key: variables.key, createdAt: Date.now(), customerName: creditCustomer?.name || 'Walk-in customer', data };
        localStorage.setItem(storageKey, JSON.stringify(attempt));
        setCreditAttempt(attempt);
      }
      const key = variables.key;
      const res = await api.post('/sales', data, { headers: { 'X-Idempotency-Key': key } });
      return res.data.data as Sale;
    },
    onSuccess: (sale, variables) => {
      if (variables.key) { try { localStorage.removeItem(storageKey); } catch { setCreditStorageError(true); } setCreditAttempt(null); }
      setCreditCustomer(null);
      setCart([]); setCustomerPhone(''); setPhoneDigits(''); setCompletedSale(sale);
      queryClient.invalidateQueries({ queryKey: ['my-sales'] });
      queryClient.invalidateQueries({ queryKey: ['products-sale'] });
    },
    onError: (err: unknown) => {
      // The sale was correctly rejected server-side — it can never land in
      // the DB with a method the shop no longer accepts. Refetch right away
      // so the button is gone from the till immediately.
      const code = (err as { response?: { data?: { code?: string } } })?.response?.data?.code;
      if (code === 'PAYMENT_METHOD_UNAVAILABLE') refetchShop();
    },
  });

  const addToCart = (product: Product) => { setQuantityModalProduct(product); };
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
  const totalAmount = cart.reduce((s, e) => s + saleLinePreview(e.product.productType, e.product.promotions, e.qty, e.unitPrice).subtotal, 0);
  const buildItems = () => cart.map((e) => ({ productId: e.product._id, quantity: e.qty, ...(e.variantId ? { variantId: e.variantId } : {}), ...(e.unitPrice !== e.product.sellingPrice ? { unitPrice: e.unitPrice } : {}) }));

  const productsData = productsRaw?.data ?? [];
  const productsTotalPages = productsRaw?.pagination?.pages ?? 1;
  const mySalesData = mySalesRaw?.data ?? [];
  const salesTotalPages = mySalesRaw?.pagination?.pages ?? 1;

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
      setMpesaModalOpen(true); return;
    }
    if (creditAttempt || creditStorageError || !creditStorageReady) return;
    if (paymentMethod === CREDIT_METHOD_KEY && creditEnabled) {
      if (!creditCustomer || !storageKey) return;
      if (creditSubmissionLock.current) return;
      if (!globalThis.crypto?.randomUUID || !navigator.locks) {
        setCreditNotice('This browser cannot safely coordinate credit sales. Use an up-to-date browser over HTTPS.');
        return;
      }
      creditSubmissionLock.current = true;
      setCreditNotice('');
      const customer = creditCustomer;
      const items = buildItems();
      void navigator.locks.request(storageKey, { ifAvailable: true }, async (lock) => {
        if (!lock) { setCreditNotice('A credit sale is being processed in another tab. Check it before continuing.'); return; }
        try {
          const saved = localStorage.getItem(storageKey);
          if (saved) { setCreditAttempt(parsePendingCreditSale(saved)); return; }
          const attempt: CreditAttempt = { key: crypto.randomUUID(), createdAt: Date.now(), customerName: customer.name, data: { items, paymentMethod: 'credit', customerId: customer._id, requireCreditBooking: true } };
          localStorage.setItem(storageKey, JSON.stringify(attempt));
          setCreditAttempt(attempt);
          await createSaleMutation.mutateAsync({ data: attempt.data, key: attempt.key }).catch(() => {});
        } catch { setCreditStorageError(true); }
      }).catch(() => setCreditNotice('Could not safely start the credit sale. Please try again.'))
        .finally(() => { creditSubmissionLock.current = false; });
      return;
    }
    createSaleMutation.mutate({ data: { items: buildItems(), paymentMethod } });
  };

  const handleCheckout = () => {
    if (!canTrade) return;
    if (!shopData || cart.length === 0 || creditAttempt || creditStorageError || !creditStorageReady || (paymentMethod === CREDIT_METHOD_KEY && creditEnabled && !creditCustomer)) return;
    if (negativeStockLines.length > 0) {
      setShowStockConfirm(true);
      return;
    }
    proceedCheckout();
  };

  const salesColumns: Column<Sale>[] = [
    {
      key: 'invoiceNumber',
      header: 'Invoice',
      render: (sale) => (
        <div className="flex items-center gap-2">
          <span className="font-semibold" style={{ color: '#0F172A' }}>#{sale.invoiceNumber}</span>
          <SaleStatusBadge status={sale.status} />
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Date',
      className: 'text-gray-500',
      render: (sale) => `${format(new Date(sale.createdAt), 'dd MMM, HH:mm')} · ${sale.items.length} item${sale.items.length !== 1 ? 's' : ''}`,
    },
    {
      key: 'paymentMethod',
      header: 'Payment',
      render: (sale) => (
        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${sale.paymentMethod === 'mpesa' ? 'bg-[#F0FDFA] text-[#0F766E]' : 'bg-gray-100 text-gray-500'}`}>
          {saleMethodLabel(sale)}
        </span>
      ),
    },
    {
      key: 'totalAmount',
      header: 'Amount',
      className: 'text-right font-bold tabular-nums',
      render: (sale) => <span style={{ color: '#0F766E' }}>{fmt(sale.totalAmount)}</span>,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">Point of sale</p>
        <h1 className="text-2xl font-bold tracking-tight" style={{ color: '#0F172A' }}>Record Sale</h1>
        <p className="text-sm text-gray-500 mt-0.5">Search products and process the sale</p>
      </div>

      <ShiftGate>
      <div className="grid xl:grid-cols-5 gap-5">
        {/* Product browser */}
        <div className="xl:col-span-3 space-y-4">
          <div className="relative">
            <label htmlFor="pos-product-search" className="sr-only">Search products for sale</label>
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" aria-hidden="true" />
            <input id="pos-product-search" name="pos-product-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search products…"
              className="w-full pl-10 pr-4 py-3 rounded-control border border-gray-200 text-sm bg-white outline-none transition-[border-color,box-shadow] duration-200 focus-visible:border-teal-700 focus-visible:ring-2 focus-visible:ring-teal-200" />
          </div>
          {productsLoading ? (
            <div className="flex justify-center py-16"><Spinner size="lg" /></div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {productsData?.map((p) => {
                  // "out"/"low" are informational only — selling past what's
                  // on hand is allowed, so the card stays clickable either way.
                  const out = p.trackInventory && p.productType !== 'bundle' && p.quantity <= 0;
                  const low = p.trackInventory && !out && p.quantity <= p.lowStockAlert;
                  return (
                    <button key={p._id} onClick={() => addToCart(p)}
                      className={`bg-white rounded-control border text-left p-4 transition-[border-color,box-shadow,transform] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 ${out ? 'border-gray-100' : 'hover:border-[#0F766E] hover:shadow-sm active:scale-95 border-gray-100'}`}>
                      <div className="w-9 h-9 rounded-lg flex items-center justify-center mb-3" style={{ backgroundColor: '#F0FDFA' }}>
                        <Package className="w-4 h-4" style={{ color: '#0F766E' }} />
                      </div>
                      <p className="text-sm font-semibold leading-tight mb-1 line-clamp-2" style={{ color: '#0F172A' }}>{p.name}</p>
                      <p className="text-base font-bold" style={{ color: '#0F766E' }}>{fmt(p.sellingPrice)}</p>
                      {p.trackInventory && p.productType !== 'bundle' && (
                        <p className={`text-xs mt-1 font-medium ${out ? 'text-red-500' : low ? 'text-amber-500' : 'text-gray-400'}`}>
                          {out ? 'Out of stock' : `${p.quantity} ${p.unitOfMeasure} left${low ? ' ⚠' : ''}`}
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

        {/* Cart + checkout */}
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

            {(creditAttempt || creditStorageError) && <div className="m-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
              {creditStorageError ? 'Cannot safely access the saved sale on this device. Check the sales and credit ledger before recording another sale.' : <>
                <p className="font-semibold">Sale awaiting confirmation</p>
                <p className="mt-1">For {creditAttempt?.customerName}. The server may have recorded it. Retry this same request before making another sale.</p>
                {creditAttempt && mayRetryCreditSale(creditAttempt.createdAt, Date.now()) ? <button className="mt-2 rounded-lg bg-amber-900 px-3 py-2 text-white disabled:opacity-50" disabled={createSaleMutation.isPending} onClick={() => createSaleMutation.mutate({ data: creditAttempt.data, key: creditAttempt.key })}>{createSaleMutation.isPending ? 'Checking…' : 'Retry confirmation'}</button> : <p className="mt-1">The retry window has expired. Check the sales and credit ledger before taking further action.</p>}
                {createSaleMutation.error && <p className="mt-2">{(createSaleMutation.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Could not confirm the sale. Check the connection and retry.'}</p>}
                <button className="mt-3 block text-left underline disabled:opacity-50" disabled={createSaleMutation.isPending} onClick={() => { if (window.confirm('Have you checked the sales and customer credit ledger and resolved this sale? Clearing this reminder does not undo a sale.')) { try { localStorage.removeItem(storageKey); setCreditAttempt(null); createSaleMutation.reset(); } catch { setCreditStorageError(true); } } }}>I checked the ledger; clear this reminder</button>
              </>}
            </div>}
            {cart.length === 0 ? (
              <div className="py-12 text-center text-gray-400">
                <ShoppingCart className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                <p className="text-sm font-medium">Cart is empty</p>
                <p className="text-xs mt-1">Click a product to add it</p>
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
                      {saleLinePreview(entry.product.productType, entry.product.promotions, entry.qty, entry.unitPrice).label && <p className="text-xs text-teal-700">{saleLinePreview(entry.product.productType, entry.product.promotions, entry.qty, entry.unitPrice).label}</p>}
                    </div>
                    <div className="flex items-center gap-1.5">
                  <button type="button" aria-label={`Decrease quantity of ${entry.product.name}`} onClick={() => updateQty(cartKey(entry), -1)} className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"><Minus className="w-3 h-3" aria-hidden="true" /></button>
                      <span className="w-8 text-center text-sm font-bold">{entry.qty}</span>
                      <button type="button" aria-label={`Increase quantity of ${entry.product.name}`} onClick={() => updateQty(cartKey(entry), 1)} className="w-7 h-7 rounded-lg border border-gray-200 flex items-center justify-center hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"><Plus className="w-3 h-3" aria-hidden="true" /></button>
                    </div>
                    <span className="text-sm font-bold min-w-[48px] text-right" style={{ color: '#0F172A' }}>{fmt(saleLinePreview(entry.product.productType, entry.product.promotions, entry.qty, entry.unitPrice).subtotal)}</span>
                    <button type="button" aria-label={`Remove ${entry.product.name} from sale`} onClick={() => removeFromCart(cartKey(entry))} className="text-gray-300 hover:text-red-400 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600"><Trash2 className="w-3.5 h-3.5" aria-hidden="true" /></button>
                  </div>
                ))}
              </div>
            )}

            {cart.length > 0 && (
              <div className="px-5 py-4 border-t border-gray-100 space-y-4">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-gray-700">Total</span>
                  <span className="text-2xl font-extrabold" style={{ color: '#0F766E' }}>{fmt(totalAmount)}</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {saleMethods.map((method) => {
                    const Icon = methodIcon(method);
                    return (
                      <button key={method.key} onClick={() => setPaymentMethod(method.key)}
                        className={`flex items-center justify-center gap-2 py-2.5 rounded-control border-2 text-sm font-semibold transition-all ${paymentMethod === method.key ? 'border-[#0F766E] bg-[#F0FDFA] text-[#0F766E]' : 'border-gray-200 text-gray-500'}`}>
                        <Icon className="w-4 h-4" /> {method.label}
                      </button>
                    );
                  })}
                </div>
                {paymentMethod === CREDIT_METHOD_KEY && creditEnabled && <div><p className="mb-2 text-sm font-semibold">Customer for this credit sale</p><CustomerPicker selected={creditCustomer} onSelect={setCreditCustomer} />{creditCustomer?.account && <p className="mt-2 text-sm text-slate-600">Available credit: {fmt(creditCustomer.account.availableCredit)}{creditCustomer.account.blocked ? ' · Credit blocked' : ''}</p>}<p className="mt-1 text-xs text-slate-500">The server checks eligibility and the final balance when the sale is recorded.</p></div>}
                {creditEnabled && !shopData?.capabilities?.guardedCreditSale && <p className="text-xs text-amber-800">Credit checkout needs a backend update before it can be used safely.</p>}
                {/* Phone entry belongs to STK Push, which needs credentials.
                    Unconfigured M-Pesa is just another button. */}
                {paymentMethod === MPESA_METHOD_KEY && mpesaEnabled && (
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5 uppercase tracking-wide">Customer Phone</label>
                    <div className="flex rounded-control border overflow-hidden" style={{ borderColor: phoneDigits && !isValidPhone ? '#ef4444' : '#e2e8f0' }}>
                      <div className="flex items-center gap-1.5 px-3 py-2.5 bg-gray-50 border-r border-gray-200 text-sm font-semibold text-gray-700 flex-shrink-0">🇰🇪 +254</div>
                      <input type="tel" value={phoneDigits} onChange={(e) => handlePhoneDigits(e.target.value)} placeholder="712 345 678" maxLength={9}
                        className="flex-1 px-3 py-2.5 text-sm bg-white outline-none tracking-widest" />
                    </div>
                    {phoneDigits && !isValidPhone && <p className="text-xs text-red-500 mt-1">Enter a valid number starting with 7 or 1</p>}
                  </div>
                )}
                {creditNotice && <p role="alert" className="text-sm text-red-700">{creditNotice}</p>}
                {createSaleMutation.error && (
                  <div className="p-3 rounded-control bg-red-50 border border-red-200 text-xs text-red-700">
                    {(createSaleMutation.error as { response?: { data?: { message?: string } } }).response?.data?.message ?? 'Sale failed. Try again.'}
                  </div>
                )}
                  {!canTrade && <p role="status" className="text-sm text-amber-800">{access ? 'Ask the shop owner to renew the subscription.' : 'Checking the shop subscription…'}</p>}
                  <button onClick={handleCheckout} disabled={!canTrade || !shopData || !saleMethods.some(method => method.key === paymentMethod) || createSaleMutation.isPending || !!creditAttempt || creditStorageError || !creditStorageReady || (paymentMethod === CREDIT_METHOD_KEY && creditEnabled && !creditCustomer) || (paymentMethod === MPESA_METHOD_KEY && mpesaEnabled && !isValidPhone)}
                  className="w-full flex items-center justify-center gap-2 py-3.5 rounded-control font-semibold text-white disabled:opacity-60" style={{ backgroundColor: '#0F766E' }}>
                  {createSaleMutation.isPending
                    ? <><span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> Processing…</>
                    : paymentMethod === MPESA_METHOD_KEY && mpesaEnabled
                    ? <><Smartphone className="w-4 h-4" /> Send M-Pesa Request ({fmt(totalAmount)})</>
                    : <><CheckCircle className="w-4 h-4" /> Complete Sale ({fmt(totalAmount)})</>}
                </button>
                <button onClick={() => setCart([])} className="w-full text-xs text-gray-400 hover:text-red-400 transition-colors py-1">Clear cart</button>
              </div>
            )}
          </div>
        </div>
      </div>
      </ShiftGate>

      {/* My Sales History */}
      {mySalesData.length > 0 && (
        <div>
          <h2 className="text-base font-bold mb-3" style={{ color: '#0F172A' }}>My Sales History</h2>
          <div className="bg-white rounded-card border border-gray-100 shadow-elevation-1 overflow-hidden">
            <Table<Sale>
              columns={salesColumns}
              data={mySalesData}
              keyExtractor={(sale) => sale._id}
              onRowClick={setSelectedSale}
            />
          </div>
          {salesTotalPages > 1 && (
            <div className="flex items-center justify-between mt-3">
              <Button variant="outline" size="sm" disabled={salesPage <= 1} onClick={() => setSalesPage((p) => Math.max(1, p - 1))}>← Previous</Button>
              <span className="text-xs font-semibold text-gray-500">Page {salesPage} of {salesTotalPages}</span>
              <Button variant="outline" size="sm" disabled={salesPage >= salesTotalPages} onClick={() => setSalesPage((p) => Math.min(salesTotalPages, p + 1))}>Next →</Button>
            </div>
          )}
        </div>
      )}

      {/* Modals */}
      {quantityModalProduct && <QuantityModal product={quantityModalProduct} inCart={inCart(quantityModalProduct._id)} onConfirm={confirmAdd} onClose={() => setQuantityModalProduct(null)} />}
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
      <MpesaPaymentModal open={mpesaModalOpen} phoneNumber={customerPhone} amount={totalAmount} onSuccess={(txId) => { setMpesaModalOpen(false); createSaleMutation.mutate({ data: { items: buildItems(), paymentMethod: 'mpesa', mpesaTransactionId: txId } }); }} onCancel={() => setMpesaModalOpen(false)} />
      {completedSale && <ReceiptSuccessModal sale={completedSale} shopName={shopName} shopConfig={shopConfig} onClose={() => setCompletedSale(null)} onNewSale={() => setCompletedSale(null)} />}
      {selectedSale && <SaleDetailModal sale={selectedSale} shopName={shopName} shopConfig={shopConfig} canRefund={canRefund} canVoid={canVoid} onClose={() => setSelectedSale(null)} />}
    </div>
  );
}
