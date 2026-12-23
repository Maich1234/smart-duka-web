'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  Users,
  BarChart3,
  CreditCard,
  Receipt,
  Wallet,
  User,
  ShoppingBag,
  LogOut,
  ChevronLeft,
  ChevronRight,
  X,
  Sparkles,
  Bell,
  MessageSquare,
  Clock,
  CalendarDays,
  Coins,
  Scale,
  Gift,
} from 'lucide-react';
import clsx from 'clsx';
import { useAuthStore } from '@/store/authStore';
import { useShop } from '@/hooks/useShop';
import { hasAnyPermission, type PermissionUser } from '@/lib/permissions';

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onMobileClose: () => void;
}

interface NavLink {
  href: string;
  icon: typeof LayoutDashboard;
  label: string;
  /** Shown only if the user holds at least one of these. Omit for everyone. */
  permissions?: string[];
  /** Shown only when the shop has switched this module on. */
  requiresFlag?: 'purchasingEnabled' | 'shiftManagementEnabled' | 'showStaffCommission';
}

interface NavGroup {
  /** null renders with no section header — used for the top-level Dashboard link. */
  label: string | null;
  links: NavLink[];
}

const ownerGroups: NavGroup[] = [
  {
    label: null,
    links: [{ href: '/owner/dashboard', icon: LayoutDashboard, label: 'Dashboard' }],
  },
  {
    label: 'Sales & Inventory',
    links: [
      { href: '/owner/inventory', icon: Package, label: 'Inventory' },
      { href: '/owner/assets', icon: Package, label: 'Business assets' },
      { href: '/owner/sales', icon: ShoppingCart, label: 'Sales' },
      { href: '/owner/customers', icon: Users, label: 'Customers' },
      { href: '/owner/credit', icon: Wallet, label: 'Credit book' },
      { href: '/owner/quotations', icon: Receipt, label: 'Quotations' },
      { href: '/owner/purchases', icon: ShoppingBag, label: 'Purchasing', requiresFlag: 'purchasingEnabled' },
    ],
  },
  {
    label: 'Team',
    links: [
      { href: '/owner/staff', icon: Users, label: 'Staff' },
      { href: '/owner/shifts', icon: Clock, label: 'Shifts', requiresFlag: 'shiftManagementEnabled' },
      { href: '/owner/reconciliation', icon: Scale, label: 'Reconciliation' },
    ],
  },
  {
    label: 'Insights',
    links: [
      { href: '/owner/reports', icon: BarChart3, label: 'Reports' },
      { href: '/owner/books', icon: Receipt, label: 'Financial records' },
      { href: '/owner/summary', icon: CalendarDays, label: 'Daily Summary' },
      { href: '/owner/insights', icon: Sparkles, label: 'Insights' },
      { href: '/owner/chat', icon: MessageSquare, label: 'Ask DuQana' },
    ],
  },
  {
    label: 'Finance',
    links: [
      { href: '/owner/expenses', icon: Receipt, label: 'Expenses' },
      { href: '/owner/payments', icon: CreditCard, label: 'M-Pesa' },
      { href: '/owner/payment-methods', icon: Wallet, label: 'Payment Methods' },
      { href: '/owner/subscription', icon: Wallet, label: 'Billing' },
    ],
  },
  {
    label: 'Account',
    links: [
      { href: '/owner/refer', icon: Gift, label: 'Refer & Earn' },
      { href: '/owner/notifications', icon: Bell, label: 'Notifications' },
      { href: '/owner/profile', icon: User, label: 'Profile' },
    ],
  },
];

const staffGroups: NavGroup[] = [
  {
    label: null,
    links: [{ href: '/staff/dashboard', icon: LayoutDashboard, label: 'Dashboard' }],
  },
  {
    label: 'Work',
    links: [
      { href: '/staff/inventory', icon: Package, label: 'Products', permissions: ['view_products'] },
      { href: '/staff/sales', icon: ShoppingCart, label: 'New Sale', permissions: ['record_sale', 'view_sales'] },
      { href: '/staff/expenses', icon: Receipt, label: 'Expenses', permissions: ['manage_expenses'] },
      { href: '/staff/commission', icon: Coins, label: 'My Commission', requiresFlag: 'showStaffCommission' },
      { href: '/staff/reconciliation', icon: Scale, label: 'My Reconciliation', permissions: ['view_reconciliation'] },
      // Purchasing lives under /owner for both roles — one route tree rather
      // than a mirrored one. The dashboard layout lets permitted staff through.
      {
        href: '/owner/purchases',
        icon: ShoppingBag,
        label: 'Purchasing',
        requiresFlag: 'purchasingEnabled',
        permissions: ['view_purchases'],
      },
    ],
  },
  {
    label: 'Account',
    links: [
      { href: '/staff/refer', icon: Gift, label: 'Refer & Earn' },
      { href: '/staff/notifications', icon: Bell, label: 'Notifications' },
      { href: '/staff/profile', icon: User, label: 'Profile' },
    ],
  },
];

/**
 * Drop links the user can't use — either because they lack the permission or
 * because the shop hasn't switched the module on — then drop any group left
 * empty by that filtering. The routes themselves are guarded too (see the
 * dashboard layout); this half just avoids offering someone a door that won't
 * open.
 */
function visibleGroups(
  groups: NavGroup[],
  user: PermissionUser,
  flags: Record<string, boolean>
): NavGroup[] {
  return groups
    .map((group) => ({
      ...group,
      links: group.links.filter((link) => {
        if (link.requiresFlag && !flags[link.requiresFlag]) return false;
        if (link.permissions && !hasAnyPermission(user, link.permissions)) return false;
        return true;
      }),
    }))
    .filter((group) => group.links.length > 0);
}

function SidebarContent({
  collapsed,
  onToggle,
  onLinkClick,
  showCloseButton,
  onClose,
}: {
  collapsed: boolean;
  onToggle: () => void;
  onLinkClick?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const { purchasingEnabled, shiftManagementEnabled, showStaffCommission } = useShop();

  const groups = visibleGroups(user?.role === 'owner' ? ownerGroups : staffGroups, user, {
    purchasingEnabled,
    shiftManagementEnabled,
    showStaffCommission,
  });

  return (
    <>
      {/* Logo */}
      <div className={clsx('flex items-center h-16 border-b border-gray-100 px-4', collapsed ? 'justify-center' : 'gap-3')}>
        <Image src="/icons/logo-mark-v2.png" alt={collapsed ? 'DuQana' : ''} width={32} height={32} className="shrink-0" />
        {!collapsed && (
          <span data-duqana-wordmark className="text-lg flex-1" style={{ color: '#0F172A' }}>DuQana</span>
        )}
        {showCloseButton && (
          <button type="button" aria-label="Close menu" onClick={onClose} className="flex size-11 shrink-0 items-center justify-center rounded-lg text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-600">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Nav links */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {groups.map((group, i) => (
          <div key={group.label ?? `top-${i}`}>
            {group.label && !collapsed && (
              <p className="px-3 pt-4 pb-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                {group.label}
              </p>
            )}
            {group.label && collapsed && <div className="border-t border-gray-100 my-2 mx-2" />}
            <div className="space-y-1">
              {group.links.map(({ href, icon: Icon, label }) => {
                const active = pathname === href || pathname.startsWith(href + '/');
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onLinkClick}
                    className={clsx(
                      'flex items-center gap-3 rounded-control transition-[background-color,color,box-shadow] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2',
                      collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5',
                      active
                        ? 'text-white shadow-elevation-1'
                        : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
                    )}
                    aria-current={active ? 'page' : undefined}
                    style={active ? { backgroundColor: '#0F766E' } : {}}
                    title={collapsed ? label : undefined}
                  >
                    <Icon aria-hidden="true" className={clsx('flex-shrink-0', collapsed ? 'w-5 h-5' : 'w-4 h-4')} />
                    {!collapsed && <span className="text-sm font-medium">{label}</span>}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* User + logout */}
      <div className="p-3 border-t border-gray-100 space-y-1">
        {!collapsed && user && (
          <div className="px-3 py-2 mb-2">
            <p className="text-xs font-semibold truncate" style={{ color: '#0F172A' }}>{user.name}</p>
            <p className="text-xs text-gray-400 truncate">{user.shop?.name}</p>
          </div>
        )}
        <button
          onClick={logout}
          className={clsx(
            'w-full flex items-center gap-3 rounded-control text-red-500 hover:bg-red-50 transition-[background-color,color] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2',
            collapsed ? 'justify-center p-2.5' : 'px-3 py-2.5'
          )}
          title={collapsed ? 'Sign Out' : undefined}
        >
          <LogOut aria-hidden="true" className={clsx('flex-shrink-0', collapsed ? 'w-5 h-5' : 'w-4 h-4')} />
          {!collapsed && <span className="text-sm font-medium">Sign Out</span>}
        </button>
      </div>

      {/* Collapse toggle — desktop only */}
      <button
        onClick={onToggle}
        type="button"
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className="hidden lg:flex absolute -right-3 top-20 w-6 h-6 bg-white border border-gray-200 rounded-full items-center justify-center shadow-sm hover:shadow-md transition-shadow"
      >
        {collapsed ? <ChevronRight aria-hidden="true" className="w-3 h-3 text-gray-500" /> : <ChevronLeft aria-hidden="true" className="w-3 h-3 text-gray-500" />}
      </button>
    </>
  );
}

export default function Sidebar({ collapsed, onToggle, mobileOpen, onMobileClose }: SidebarProps) {
  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={onMobileClose}
        />
      )}

      {/* Mobile drawer */}
      <aside
        className={clsx(
          'fixed left-0 top-0 z-50 flex h-dvh w-72 max-w-[calc(100%_-_2.75rem)] flex-col border-r border-gray-100 transition-transform duration-300 motion-reduce:transition-none lg:hidden',
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        )}
        inert={!mobileOpen}
        style={{ backgroundColor: 'white' }}
      >
        <SidebarContent
          collapsed={false}
          onToggle={onToggle}
          onLinkClick={onMobileClose}
          showCloseButton
          onClose={onMobileClose}
        />
      </aside>

      {/* Desktop sidebar */}
      <aside
        className={clsx(
          'hidden lg:flex fixed left-0 top-0 h-screen flex-col border-r border-gray-100 transition-[width] duration-300 z-30 motion-reduce:transition-none',
          collapsed ? 'w-16' : 'w-64'
        )}
        style={{ backgroundColor: 'white' }}
      >
        <SidebarContent collapsed={collapsed} onToggle={onToggle} />
      </aside>
    </>
  );
}
