'use client';

import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowRight, Check, Plus, Receipt, Package, ChartNoAxesCombined, HelpCircle } from 'lucide-react';
import { createPublicQueryClient } from '@/lib/publicQueryClient';
import { getPublicPlans, type PublicPlan } from '@/services/publicMarketing';
import { SiteNav } from '@/components/marketing/SiteNav';
import { SiteFooter } from '@/components/marketing/SiteFooter';
import ShopDemo from './ShopDemo';
import '@/app/landing.css';

const steps = [
  ['Create your shop account', 'Add your shop details and choose the currency you use.'],
  ['Enter your products', 'Add prices and the quantities currently in stock.'],
  ['Record a sale', 'Pick a product, enter the quantity and record cash, M-Pesa or a sale on credit.'],
];

function PricingCards({ plans }: { plans: PublicPlan[] }) {
  const starter = plans.find(plan => plan.slug === 'starter');
  const growth = plans.find(plan => plan.slug === 'growth');
  const normalize = (text: string) => text.trim().toLowerCase();
  const starterFeatures = new Set(starter?.highlights.map(normalize));
  const growthFeatures = new Set([...starterFeatures, ...(growth?.highlights.map(normalize) ?? [])]);

  return (
    <div className="plans">
      {[...plans].sort((a, b) => (a.minUsers ?? a.maxStaff) - (b.minUsers ?? b.maxStaff) || a.monthlyPrice - b.monthlyPrice).map(plan => {
        const featured = plan.slug === 'starter';
        const inherited = plan.slug === 'growth' ? starter : plan.slug === 'business' ? growth ?? starter : undefined;
        const inheritedFeatures = inherited?.slug === 'growth' ? growthFeatures : starterFeatures;
        const highlights = plan.highlights.filter(item => {
          const label = normalize(item);
          if (plan.slug === 'business' && [
            'everything in starter',
            'everything in growth',
            '9 or more shop users',
            'better value for larger teams',
          ].includes(label)) return false;
          return !inherited || !inheritedFeatures.has(label);
        });
        const minUsers = plan.minUsers ?? 1;
        const teamSize = plan.unlimitedUsers ? `${plan.minUsers ?? plan.maxStaff}+` : `${minUsers}–${plan.maxStaff}`;
        const monthlyTotal = plan.monthlyPrice + (plan.monthlyCharge ?? 0);

        return (
          <article className={featured ? 'plan plan-featured' : 'plan'} key={plan.slug} aria-labelledby={`pricing-${plan.slug}`}>
            <header className="plan-header">
              <h3 className="plan-top" id={`pricing-${plan.slug}`}>{plan.name}</h3>
              {featured && plan.billingType === 'flat' && <span className="plan-badge">For teams of {teamSize}</span>}
            </header>
            <div className="plan-price">{plan.currency} {monthlyTotal.toLocaleString('en-KE')} <span>/ month{plan.billingType === 'per_staff' ? ' per staff' : ''}</span></div>
            {plan.billingType === 'flat' && (
              <p className="plan-team">{featured ? 'Includes the shop owner.' : `${teamSize} shop users, including the owner.`}</p>
            )}
            <div className="plan-features">
              {inherited && <p className="plan-included">Includes all {inherited.name} features</p>}
              {highlights.length > 0 && (
                <ul>{highlights.slice(0, 4).map(item => (
                  <li key={item}><Check size={16} aria-hidden="true" />{normalize(item) === 'advanced analytics' ? 'Advanced inventory analytics' : normalize(item) === 'ai-powered business insights' ? 'Ask DuQana to explain changes in your sales or stock' : item}</li>
                ))}</ul>
              )}
            </div>
            {highlights.length > 4 && <details><summary>See {highlights.length - 4} more features</summary><ul>{highlights.slice(4).map(item => <li key={item}><Check size={16} aria-hidden />{item}</li>)}</ul></details>}
            <div className="plan-action">
              {plan.trialDays > 0 && (
                <p className="plan-trial"><strong>{plan.trialDays} days free.</strong> No card or M-Pesa deposit required to start.</p>
              )}
              <Link href="/register" className="button button-light">
                {plan.trialDays ? 'Start free trial' : 'Create account'} <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export default function LandingPage() {
  const [publicClient] = useState(createPublicQueryClient);
  const plans = useQuery({ queryKey: ['public-plans'], queryFn: getPublicPlans, staleTime: 60_000, refetchOnMount: 'always', refetchOnWindowFocus: 'always', refetchInterval: 60_000, refetchIntervalInBackground: false, retry: 1 }, publicClient);
  const trial = plans.data?.find(plan => plan.slug === 'starter')?.trialDays;
  return <div className="landing">
    <SiteNav />
    <main id="main-content" tabIndex={-1}>
      <section className="dq-hero" data-enter>
        <div className="wrap dq-wrap dq-split">
          <div className="dq-copy hero-text">
        <h1>Point of sale.<span>For Kenyan shops.</span></h1>
            <p>Record cash and M-Pesa sales, track stock and see what customers owe, all from your phone.</p>
            <div className="dq-actions"><Link href="/register" className="button button-light">Start free trial <ArrowRight size={18} /></Link><a href="#how-it-works" className="dq-link">How it works <ArrowDown size={16} /></a></div>
            <small>{trial ? trial + ' days free. ' : ''}No card or M-Pesa deposit required.</small>
          </div>
          <ShopDemo />
        </div>
      </section>
      <section id="features">
        <div className="wrap dq-wrap dq-block">
          <h2>DuQana checkout, stock and reports</h2>
          <div className="dq-benefits">
          {[
            { icon: Receipt, name: 'Record a sale', body: 'Scan a barcode, choose how the customer paid and share a receipt they can verify.', slug: 'recording-sales', link: 'Checkout guide' },
            { icon: Package, name: 'Know what to reorder', body: 'Each sale updates your stock count. Check low-stock alerts before placing an order.', slug: 'managing-stock', link: 'Stock guide' },
            { icon: ChartNoAxesCombined, name: 'Check the day’s takings', body: 'Compare cash and M-Pesa totals, look up individual sales and see who served each customer.', slug: 'sales-reports', link: 'Sales reports' },
          ].map(({ icon: Icon, name, body, slug, link }) => <article key={slug}><Icon size={30} aria-hidden /><h3>{name === 'Record a sale' ? 'DuQana checkout' : name === 'Know what to reorder' ? 'DuQana stock alerts' : 'DuQana sales reports'}</h3><p>{body}</p><Link className="dq-link" href={'/help/' + slug}>{link}<ArrowRight size={16} /></Link></article>)}
          </div>
          <div className="dq-feature-proof" aria-label="What stays connected after a sale">
            <span><strong>PAYMENT</strong>Cash or M-Pesa</span>
            <span><strong>STOCK</strong>Quantity updates</span>
            <span><strong>RECORD</strong>Receipt and report</span>
          </div>
        </div>
      </section>
      <section className="dq-workflow">
        <div className="wrap dq-wrap dq-split dq-block">
          <div className="dq-workflow-copy">
            <p className="dq-kicker">THE DAILY LOOP</p>
            <h2>One sale updates the rest of the shop.</h2>
            <p>Record the payment once and DuQana keeps the useful parts together: today&apos;s takings, what is left on the shelf and what needs your attention next.</p>
            <div className="dq-workflow-list" aria-label="What DuQana updates after a sale">
              <span><strong>01</strong>Sale total</span>
              <span><strong>02</strong>Stock count</span>
              <span><strong>03</strong>Daily report</span>
            </div>
            <Link className="dq-link" href="/features">See all features <ArrowRight size={16} /></Link>
          </div>
          <div className="dq-workflow-visual">
            <div className="dq-insight-label">A clearer end to the day</div>
            <Image src="/images/hero-insight-card.png" alt="DuQana insight card showing a peak sales day" width={480} height={430} sizes="(max-width: 900px) 70vw, 26vw" />
          </div>
        </div>
      </section>
      <section id="how-it-works" className="dq-soft">
        <div className="wrap dq-wrap dq-block dq-split">
          <div><h2>Set up your shop</h2><ol>{steps.map(([title, text], index) => <li key={title}><span>{index+1}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}</ol>
          <Link href="/help/getting-started" className="dq-link">Read the setup guide <ArrowRight size={16} /></Link></div>
          <Image src="/images/shop-editorial.webp" alt="Shopkeeper checking his phone at the counter" width={900} height={760} sizes="(max-width: 800px) 90vw, 48vw" />
        </div>
      </section>
      <section id="pricing">
        <div className="wrap dq-wrap dq-block">
          <h2><Receipt size={32} aria-hidden />Pricing by team size</h2>
          <p className="dq-intro">Count everyone who needs access, including the owner.</p>
          {plans.isPending ? <p className="plan-status" role="status">Loading current plans…</p> : plans.isError ? <div className="plan-status" role="alert">We couldn’t load pricing. <button onClick={() => plans.refetch()}>Try again</button> or <Link href="/contact">ask us about plans</Link>.</div> : !plans.data?.length ? <p className="plan-status">Plans are currently unavailable. <Link href="/contact">Ask us about pricing</Link>.</p> : <PricingCards plans={plans.data} />}
        </div>
      </section>
      <section className="dq-faq"><div className="wrap dq-wrap dq-faq-inner"><div><h2><HelpCircle size={32} aria-hidden />Shop owners’ questions</h2></div><div className="dq-faq-content">
        {[
          ['Can I sell on credit?', 'Yes. Choose credit at checkout, then record repayments against the customer’s balance.'],
          ['Can I use my phone?', 'Yes. Open DuQana in your phone’s browser and sign in with your shop account.'],
          ['Can staff use separate accounts?', 'Yes. Give staff their own sign-ins and choose which records and settings each person can access.'],
        ].map(([q, answer]) => <details key={q}><summary>{q}<Plus size={20} /></summary><p>{answer}</p></details>)}
        <Link className="dq-link" href="/contact">Ask the team <ArrowRight size={16} /></Link>
        <div className="dq-faq-cta">
          <div><p className="dq-kicker">READY WHEN YOU ARE</p><h3>Record your first sale with DuQana.</h3><p>Sales, stock and receipts stay together from the first transaction.</p></div>
          <Link href="/register" className="button button-light">Start free trial <ArrowRight size={18} /></Link>
        </div>
      </div></div></section>
    </main>
    <SiteFooter />
  </div>;
}
