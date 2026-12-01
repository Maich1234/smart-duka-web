import api from '@/lib/api';
import type { ShopPaymentMethod } from '@/lib/paymentMethods';
import type { CreditSettings } from '@/lib/creditSettings';

/**
 * The shop document, mirroring the mobile app's services/shop.ts so the two
 * clients agree on what a shop is.
 */
export interface Shop {
  _id: string;
  name: string;
  address: string;
  phone: string;
  email: string;
  taxRate: number;
  country: string;
  currency: string;
  isActive: boolean;
  county?: string;
  subCounty?: string;
  receiptThankYouNote?: string;
  logoUrl?: string;
  motto?: string;
  /** Owner feature flag: staff must clock in before selling. */
  shiftManagementEnabled?: boolean;
  /** Owner feature flag: staff can preview commission while selling and view their own earnings. */
  showStaffCommission?: boolean;
  /** Owner feature flag: the whole Purchasing module is hidden from navigation until this is on. */
  purchasingEnabled?: boolean;
  /**
   * Shop-wide default for spreading additional purchase costs (transport,
   * packaging, ...) across a purchase's products when updating their average
   * cost. Snapshotted per-purchase, so changing this later never rewrites
   * history. 'none' = costs are tracked for reporting but never blended in.
   */
  purchaseCostAllocationMethod?: 'quantity' | 'value' | 'none';
  /**
   * Owner feature flag: Gemini-powered features (Daily Insight, business
   * chat) are available. Independent of subscription tier — a subscriber can
   * still opt out of AI processing for their shop.
   */
  aiEnabled?: boolean;
  aiConsentVersion?: number;
  /**
   * The till's payment buttons, owner-managed and ordered. Absent on shops
   * predating the setting — read it through resolveSaleMethods(), which falls
   * back to Cash + M-PESA.
   */
  paymentMethods?: ShopPaymentMethod[];
  creditSettings?: CreditSettings;
  capabilities?: { guardedCreditSale?: boolean; guardedQuotationMutations?: boolean };
  /** ISO timestamp — earliest possible sale date, used to bound date pickers. */
  createdAt?: string;
}

export interface ShopConfigResponse {
  success: boolean;
  data: Shop;
}

/**
 * Every field is optional and the server merges rather than replaces: the
 * controller guards each one with `!== undefined` (see shopController.js
 * updateShopConfig). So sending just the field you changed is safe and will
 * not blank out the rest.
 *
 * The one exception is `paymentMethods`, which is sent whole and stored
 * whole — a partial merge would make removing a button impossible.
 */
export interface UpdateShopConfigData {
  name?: string;
  address?: string;
  county?: string;
  subCounty?: string;
  phone?: string;
  email?: string;
  taxRate?: number;
  country?: string;
  currency?: string;
  receiptThankYouNote?: string;
  logoUrl?: string;
  motto?: string;
  shiftManagementEnabled?: boolean;
  showStaffCommission?: boolean;
  purchasingEnabled?: boolean;
  purchaseCostAllocationMethod?: 'quantity' | 'value' | 'none';
  paymentMethods?: ShopPaymentMethod[];
  creditSettings?: Partial<CreditSettings>;
}

export async function getShopConfig(): Promise<Shop> {
  const res = await api.get<ShopConfigResponse>('/shop');
  return res.data.data;
}

export async function updateAiConsent(enabled: boolean): Promise<ShopConfigResponse> {
  const res = await api.put<ShopConfigResponse>('/shop/ai-consent', {
    aiEnabled: enabled,
    ...(enabled ? { aiConsentVersion: 1 } : {}),
  });
  return res.data;
}

export async function updateShopConfig(data: UpdateShopConfigData): Promise<Shop> {
  const res = await api.put<ShopConfigResponse>('/shop', data);
  return res.data.data;
}

/** Multipart upload; the backend stores it on Cloudinary and returns the URL. */
export async function uploadShopLogo(file: File): Promise<string> {
  const form = new FormData();
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose an image smaller than 25 MB.');
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('Could not open that image. Choose a PNG, JPEG, or WebP logo.');
  });
  try {
    if (image.width * image.height > 64_000_000) throw new Error('Choose an image with a lower resolution.');
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser could not resize the logo.');
    for (const edge of [384, 256, 192]) {
      const scale = Math.min(1, edge / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (blob && blob.size > 0 && blob.size <= 256 * 1024) {
        form.append('logo', blob, 'logo.png');
        break;
      }
    }
  } finally {
    image.close();
  }
  if (!form.has('logo')) throw new Error('Could not make this logo small enough. Choose a simpler image.');
  const res = await api.post<{ success: boolean; data: { logoUrl: string } }>('/shop/logo', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data.data.logoUrl;
}
