import clsx from 'clsx';

interface SkeletonProps {
  className?: string;
  label?: string;
}

/** Layout-preserving loading primitives shared by web screens. */
export function SkeletonBlock({ className, label = 'Loading' }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={clsx('block animate-[skeleton-sweep_1.4s_ease-in-out_infinite] rounded-control bg-slate-200 motion-reduce:animate-none', className)}
      data-loading-label={label}
    />
  );
}

export function SkeletonText({ className }: SkeletonProps) {
  return <SkeletonBlock className={clsx('h-4', className)} />;
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="space-y-3">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center justify-between gap-4 rounded-control border border-slate-100 bg-white p-3">
          <div className="min-w-0 flex-1 space-y-2">
            <SkeletonText className="w-2/5" />
            <SkeletonText className="h-3 w-1/4" />
          </div>
          <SkeletonText className="h-4 w-16" />
        </div>
      ))}
    </div>
  );
}
