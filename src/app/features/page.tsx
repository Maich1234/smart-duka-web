import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, BarChart3, CreditCard, Package, Receipt, ShieldCheck, Smartphone } from 'lucide-react';
import { SiteFooter } from '@/components/marketing/SiteFooter';
import { SiteNav } from '@/components/marketing/SiteNav';
import { publicMetadata } from '@/lib/seo';

export const metadata = publicMetadata('DuQana features | Sales, stock and shop records', 'See how DuQana helps Kenyan shops record sales, manage inventory, accept M-Pesa and understand the day.', '/features');

const features = [
  { icon: Receipt, title: 'Sales that update stock', text: 'Search or scan a product, record the quantity and choose how the customer paid. The sale and stock balance stay connected.' },
  { icon: Package, title: 'Inventory you can trust', text: 'Track quantities, purchases, suppliers and low stock in one place, so restocking starts with a clear picture.' },
  { icon: CreditCard, title: 'Payments that fit the counter', text: 'Record cash, M-Pesa, Airtel Money, bank transfers or a customer balance without keeping separate notebooks.' },
  { icon: BarChart3, title: 'Reports for better decisions', text: 'Review what sold, how customers paid and who recorded each sale before you decide what to do next.' },
  { icon: ShieldCheck, title: 'Staff access you control', text: 'Give each team member the access they need while keeping business settings and sensitive records in the owner’s hands.' },
  { icon: Smartphone, title: 'Made for a phone first day', text: 'Keep the shop moving from the device already in your hand, with cloud backup and an offline mode for unreliable connections.' },
];

export default function FeaturesPage() {
  return <div className="min-h-screen bg-[#F7F6F0] text-slate-900">
    <SiteNav active="/features" />
    <main>
      <section className="relative overflow-hidden bg-[#163D34] px-5 py-20 text-white lg:py-28">
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1fr_0.9fr]">
          <div><p className="mb-5 text-sm font-semibold uppercase tracking-[0.18em] text-teal-100">Everything behind the counter</p><h1 className="max-w-3xl text-5xl font-semibold leading-none tracking-[-0.04em] lg:text-7xl">A clearer shop, from the first sale to the last report.</h1><p className="mt-7 max-w-xl text-lg leading-relaxed text-teal-50">DuQana connects the records that are usually spread across a till, a notebook and a phone.</p><Link href="/register" className="mt-9 inline-flex items-center gap-3 bg-[#F4F1E4] px-5 py-4 font-semibold text-[#163D34]">Start with a free trial <ArrowRight size={18} /></Link></div>
          <div className="overflow-hidden rounded-2xl bg-[#0D2B25]"><Image src="/images/hero-photo.jpg" alt="Shopkeeper showing a phone with a shop dashboard" width={600} height={430} className="h-full w-full object-cover" priority /></div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-5 py-20 lg:py-28"><div className="mb-12 max-w-2xl"><p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-teal-700">The useful bits</p><h2 className="text-4xl font-semibold leading-tight tracking-[-0.03em] lg:text-5xl">The everyday jobs, kept together.</h2></div><div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">{features.map(({ icon: Icon, ...feature }) => <article key={feature.title} className="rounded-2xl border border-slate-200 bg-white p-7"><Icon className="mb-7 text-teal-700" size={28} aria-hidden="true" /><h3 className="mb-3 text-xl font-semibold">{feature.title}</h3><p className="leading-relaxed text-slate-600">{feature.text}</p></article>)}</div></section>
      <section className="bg-white px-5 py-20 lg:py-28"><div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-2"><div className="overflow-hidden rounded-2xl"><Image src="/images/duqana-stocktake-1280.webp" alt="Shopkeeper checking stock in a well stocked store" width={1280} height={720} className="w-full object-cover" /></div><div><p className="mb-4 text-sm font-semibold uppercase tracking-[0.18em] text-teal-700">One connected record</p><h2 className="text-4xl font-semibold leading-tight tracking-[-0.03em]">What leaves the shelf should show up in the numbers.</h2><p className="mt-6 text-lg leading-relaxed text-slate-600">When sales, stock, payments and customer balances share the same record, you spend less time reconstructing the day and more time running the shop.</p><Link href="/#pricing" className="mt-8 inline-flex items-center gap-2 font-semibold text-teal-700">See plans and pricing <ArrowRight size={17} /></Link></div></div></section>
      <section className="mx-auto max-w-4xl px-5 py-20 text-center lg:py-28"><h2 className="text-4xl font-semibold leading-tight tracking-[-0.03em] lg:text-5xl">Ready to make the next sale easier to account for?</h2><p className="mx-auto mt-5 max-w-xl text-lg text-slate-600">Start with the shop records you already keep, then add detail as you go.</p><Link href="/register" className="mt-8 inline-flex items-center gap-3 bg-[#163D34] px-5 py-4 font-semibold text-white">Create your account <ArrowRight size={18} /></Link></section>
    </main>
    <SiteFooter />
  </div>;
}
