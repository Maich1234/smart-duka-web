import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getMySubscription } from '@/services/subscription';
import { useAuthStore } from '@/store/authStore';

/**
 * The shop's subscription + derived access state (trialing/active/grace/
 * locked) — drives the trial banner and the paywall lock. `access` stays
 * undefined while loading so callers never lock on missing data.
 */
export const useSubscription = () => {
  const user = useAuthStore((s) => s.user);
  const query = useQuery({
    queryKey: ['subscription'],
    queryFn: getMySubscription,
    enabled: !!user,
    staleTime: 5 * 60_000,
  });

  const serverAccess = query.data?.data?.access;
  const deadline = serverAccess?.expiresAt ? Date.parse(serverAccess.expiresAt) : NaN;
  const [clock, setClock] = useState(0);
  useEffect(() => {
    const remaining = deadline - Date.now();
    const timer = remaining > 0 ? setTimeout(() => setClock(Date.now()), Math.min(remaining, 2_147_000_000)) : undefined;
    const refreshClock = () => setClock(Date.now());
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
    };
  }, [deadline, clock]);
  const canTrade = Number.isFinite(deadline) && Date.now() < deadline && serverAccess?.state !== 'locked';
  const access = serverAccess && !canTrade && serverAccess.expiresAt
    ? { ...serverAccess, state: 'locked' as const, graceDaysLeft: 0 }
    : serverAccess;

  const subscription = query.data?.data?.subscription ?? null;
  const plan = subscription?.plan && typeof subscription.plan === 'object' ? subscription.plan : null;

  return {
    subscription,
    /** The populated plan doc (chatLimits, features, pricing, ...) — null while loading or if plan is unpopulated. */
    plan,
    access,
    canTrade,
    renewal: query.data?.data?.renewal ?? null,
    isLoading: query.isLoading,
    refetch: query.refetch,
  };
};

/** Invalidate after trial activation / payment / cancellation so the banner and lock update. */
export const useInvalidateSubscription = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['subscription'] });
};
