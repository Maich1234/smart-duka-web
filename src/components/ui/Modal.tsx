'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import clsx from 'clsx';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  dismissible?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
}

const sizeMap = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-4xl',
};

// Keep in sync with the duration-150 transition classes below.
const TRANSITION_MS = 150;

export default function Modal({ isOpen, onClose, title, children, dismissible = true, size = 'md' }: ModalProps) {
  // Mounted stays true through the exit transition; visible drives the
  // opacity/scale so open and close both animate instead of snapping.
  const [mounted, setMounted] = useState(isOpen);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setMounted(true);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const timeout = setTimeout(() => setMounted(false), TRANSITION_MS);
    return () => clearTimeout(timeout);
  }, [isOpen]);

  const dialog = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const dismiss = useRef({ onClose, dismissible });
  dismiss.current = { onClose, dismissible };

  useEffect(() => {
    if (!isOpen || !mounted) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && dismiss.current.dismissible) dismiss.current.onClose();
      if (event.key !== 'Tab') return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]') ?? []);
      const first = controls[0];
      const last = controls.at(-1);
      const active = document.activeElement;
      if (!first || !dialog.current?.contains(active) || (event.shiftKey ? active === first || active === dialog.current : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last ?? dialog.current : first ?? dialog.current)?.focus();
      }
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    if (!dialog.current?.contains(previousFocus)) dialog.current?.focus();
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, [isOpen, mounted]);

  if (!mounted) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        className={clsx(
          'absolute inset-0 bg-black/50 transition-opacity duration-150 motion-reduce:transition-none',
          visible ? 'opacity-100' : 'opacity-0'
        )}
        onClick={dismissible ? onClose : undefined}
      />
      <div ref={dialog} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : 'Dialog'}
        className={clsx(
          'relative w-full bg-white rounded-modal shadow-elevation-3 flex flex-col max-h-[90dvh] outline-none transition-[opacity,transform] duration-200 ease-out overscroll-contain',
          visible ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.98]',
          sizeMap[size]
        )}
      >
        {title && (
          <div className="flex items-center justify-between p-6 border-b border-gray-100">
            <h2 id={titleId} className="text-lg font-bold" style={{ color: '#0F172A' }}>{title}</h2>
            <button
              onClick={onClose}
            disabled={!dismissible}
            aria-label="Close dialog"
              className="min-h-11 min-w-11 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-[background-color,color] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {!title && (
          <button
            onClick={onClose}
            disabled={!dismissible}
            aria-label="Close dialog"
            className="absolute top-4 right-4 min-h-11 min-w-11 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-[background-color,color] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2 disabled:opacity-40 z-10"
          >
            <X className="w-4 h-4" />
          </button>
        )}
        <div className="overflow-y-auto overscroll-contain flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}
