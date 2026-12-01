'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Sparkles, ShieldCheck, HelpCircle, ChevronRight } from 'lucide-react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Modal from '@/components/ui/Modal';
import { useAiAccess } from '@/hooks/useAiAccess';
import { SHOP_QUERY_KEY } from '@/hooks/useShop';
import { updateAiConsent } from '@/services/shop';

// This article lives here now. It used to point at the mobile app's hosted
// Help Center, which was correct before this app became the canonical front
// end and stale afterwards.
const HELP_URL = '/help/duqana-ai';

/**
 * Profile's "DuQana AI" card — its own section, separate from the plain
 * Shop Details form, since this one combines subscription-gated upsell with
 * an owner opt-in/out once subscribed (see hooks/useAiAccess.ts).
 */
export function DuQanaAiCard() {
  const { state, aiEnabled } = useAiAccess();
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [confirmEnable, setConfirmEnable] = useState(false);
  const [error, setError] = useState('');
  const queryClient = useQueryClient();

  const toggleMutation = useMutation({
    mutationFn: updateAiConsent,
    onSuccess: () => {
      setError('');
      setConfirmEnable(false);
      queryClient.invalidateQueries({ queryKey: SHOP_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ['aiInsight'] });
    },
    onError: (err: { response?: { data?: { message?: string } } }) => {
      setError(err?.response?.data?.message ?? 'Could not save that. Try again.');
    },
  });

  const canManageAi = aiEnabled || state === 'disabled' || state === 'enabled';

  return (
    <Card>
      <div className="flex items-center gap-3 mb-5">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: '#FEF3C7' }}>
          <Sparkles className="w-5 h-5" style={{ color: '#B45309' }} />
        </div>
        <h2 className="font-bold" style={{ color: '#0F172A' }}>DuQana AI</h2>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">{error}</div>
      )}

      {!canManageAi ? (
        <Link href="/owner/subscription" className="flex items-center justify-between gap-3 group">
          <p className="text-sm text-gray-500 max-w-sm">
            Daily insights and a business chat assistant, included with any active subscription.
          </p>
          <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 shrink-0" />
        </Link>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-medium" style={{ color: '#0F172A' }}>Enable DuQana AI</p>
              <p className="text-xs text-gray-500 mt-0.5">Daily insights and a business chat assistant, powered by Gemini</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={aiEnabled}
              aria-label="Enable Duqana AI"
              disabled={toggleMutation.isPending}
              onClick={() => aiEnabled ? toggleMutation.mutate(false) : setConfirmEnable(true)}
              className="relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50"
              style={{ backgroundColor: aiEnabled ? '#0F766E' : '#E5E7EB' }}
            >
              <span
                className="inline-block h-4 w-4 transform rounded-full bg-white transition-transform"
                style={{ transform: aiEnabled ? 'translateX(22px)' : 'translateX(4px)' }}
              />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowPrivacy(true)}
            className="w-full flex items-center justify-between gap-3 pt-4 border-t border-gray-100 text-left group"
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#CCFBF1' }}>
                <ShieldCheck className="w-4 h-4" style={{ color: '#0F766E' }} />
              </div>
              <div>
                <p className="text-sm font-medium" style={{ color: '#0F172A' }}>What data does Gemini see?</p>
                <p className="text-xs text-gray-500 mt-0.5">Review what&apos;s shared and how it&apos;s stored</p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 shrink-0" />
          </button>
        </div>
      )}

      {/* New tab on purpose: the surrounding page is a settings form, and
          navigating away mid-edit would discard unsaved changes. */}
      <Link
        href={HELP_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="w-full flex items-center justify-between gap-3 pt-4 mt-4 border-t border-gray-100 text-left group"
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ backgroundColor: '#CCFBF1' }}>
            <HelpCircle className="w-4 h-4" style={{ color: '#0F766E' }} />
          </div>
          <div>
            <p className="text-sm font-medium" style={{ color: '#0F172A' }}>Help with DuQana AI</p>
            <p className="text-xs text-gray-500 mt-0.5">How it works, what it can do, and how to turn it on</p>
          </div>
        </div>
        <ChevronRight className="w-4 h-4 text-gray-300 group-hover:text-gray-500 shrink-0" />
      </Link>

      <Modal isOpen={confirmEnable} onClose={() => setConfirmEnable(false)} title="Share data with Google Gemini?" size="sm">
        <p className="text-sm text-gray-600 leading-relaxed">
          Duqana sends your chat messages and relevant shop data, such as sales, inventory, expenses, and staff
          performance, to Google Gemini to generate answers and insights. Duqana stores chat history so you
          can revisit it. Avoid entering personal information in chat. You can turn AI off in Settings.
        </p>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="outline" onClick={() => setConfirmEnable(false)}>Cancel</Button>
          <Button loading={toggleMutation.isPending} onClick={() => toggleMutation.mutate(true)}>Enable AI</Button>
        </div>
      </Modal>
      <Modal isOpen={showPrivacy} onClose={() => setShowPrivacy(false)} title="DuQana AI & your data" size="sm">
        <p className="text-sm text-gray-600 leading-relaxed">
          DuQana AI (powered by Google Gemini) reads a summary of your shop&apos;s sales, inventory, expenses, and aggregated staff performance to answer questions and generate insights. Your chat messages are also sent to Gemini. Avoid entering personal information in chat.
        </p>
        <p className="text-sm text-gray-600 leading-relaxed mt-3">
          Conversations are stored securely and linked to your shop so you can revisit them later.
        </p>
        <p className="text-sm text-gray-600 leading-relaxed mt-3">
          Turning AI off prevents new Gemini requests for your shop.
        </p>
      </Modal>
    </Card>
  );
}
