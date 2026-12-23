'use client';

import { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { useSubscription } from '@/hooks/useSubscription';
import { useShop } from '@/hooks/useShop';
import { preloadLogo } from '@/hooks/useLogoPreload';
import Sidebar from '@/components/dashboard/Sidebar';
import Header from '@/components/dashboard/Header';
import Spinner from '@/components/ui/Spinner';
import SessionExpiredHandler from '@/components/auth/SessionExpiredHandler';
import ImpersonationBanner from '@/components/auth/ImpersonationBanner';
import QueryFailureNotice from '@/components/dashboard/QueryFailureNotice';
import NoAccessPanel from '@/components/dashboard/NoAccessPanel';
import { canAccessRoute } from '@/lib/permissions';
import clsx from 'clsx';

/**
 * Owner-prefixed routes that permitted staff may also open.
 *
 * Purchasing is mounted once, under /owner, rather than mirrored under both
 * roles the way the mobile app does it — one route tree is less to keep in
 * sync. Access is decided by permission (see ROUTE_PERMISSIONS), not by the
 * URL prefix.
 */
const STAFF_REACHABLE_OWNER_ROUTES = ['/owner/purchases'];

const isStaffReachable = (pathname: string) =>
  STAFF_REACHABLE_OWNER_ROUTES.some((prefix) => pathname === prefix || pathname.startsWith(prefix + '/'));

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const canReadWhenLocked = ['/owner/subscription', '/owner/profile', '/owner/sales'].some(
    (path) => pathname === path || pathname.startsWith(path + '/'),
  );
  const { isAuthenticated, user } = useAuthStore();
  const { access, isLoading: subscriptionLoading } = useSubscription();
  const { shop } = useShop();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fetch + cache the receipt logo as soon as it's known, regardless of
  // whether the user ever opens the sales tab — so it's already a local
  // data: URI, not a live fetch, by the time someone prints while offline.
  useEffect(() => {
    preloadLogo(shop?.logoUrl);
  }, [shop?.logoUrl]);

  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mounted) return;
    if (!isAuthenticated) {
      router.push('/login');
      return;
    }
    if (user?.role === 'staff' && pathname.startsWith('/owner') && !isStaffReachable(pathname)) {
      router.push('/staff/dashboard');
      return;
    } else if (user?.role === 'owner' && pathname.startsWith('/staff')) {
      router.push('/owner/dashboard');
      return;
    }

    // Subscription + grace period exhausted → every owner route funnels to
    // the paywall until an M-PESA payment lands, same as the mobile app's
    // owner layout. Staff aren't paywalled either, matching mobile.
    if (user?.role === 'owner' && access?.state === 'locked' && !canReadWhenLocked) {
      router.push('/owner/subscription');
    }
  }, [mounted, isAuthenticated, user, access, pathname, router, canReadWhenLocked]);

  // access is undefined until this resolves — rendering real content before
  // then lets a locked owner's dashboard flash on screen for a frame before
  // the redirect effect above catches up.
  if (!mounted || !isAuthenticated || (user?.role === 'owner' && subscriptionLoading)) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: '#F8FAFC' }}>
        <Spinner size="lg" />
      </div>
    );
  }

  // Effects handle navigation; this gate prevents a disallowed page from
  // mounting and starting queries before that navigation completes.
  const wrongRole = !user ||
    (user.role === 'staff' && pathname.startsWith('/owner') && !isStaffReachable(pathname)) ||
    (user.role === 'owner' && pathname.startsWith('/staff'));
  const subscriptionLocked = user?.role === 'owner' && access?.state === 'locked' && !canReadWhenLocked;
  if (wrongRole || subscriptionLocked) return <div className="flex min-h-screen items-center justify-center"><Spinner size="lg" /></div>;

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F8FAFC' }}>
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-control focus:bg-white focus:px-4 focus:py-3 focus:font-semibold focus:text-teal-800 focus:shadow-elevation-2">
        Skip to content
      </a>
      <SessionExpiredHandler />
      <ImpersonationBanner />
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />
      <div
        className={clsx(
          'flex min-h-screen min-w-0 flex-col transition-[margin-left] duration-300 motion-reduce:transition-none',
          collapsed ? 'lg:ml-16' : 'lg:ml-64'
        )}
      >
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main id="main-content" className="min-w-0 flex-1 overflow-auto">
          <div className="mx-auto w-full max-w-[1600px] p-4 lg:p-6 xl:p-8">
            <QueryFailureNotice />
            {canAccessRoute(user, pathname) ? (
              children
            ) : (
              <NoAccessPanel homeHref={user?.role === 'owner' ? '/owner/dashboard' : '/staff/dashboard'} />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
