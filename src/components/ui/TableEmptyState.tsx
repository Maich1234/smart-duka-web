interface TableEmptyStateProps {
  kind: 'first-use' | 'filtered' | 'completed';
  title: string;
  detail?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export default function TableEmptyState({ kind, title, detail, actionLabel, onAction }: TableEmptyStateProps) {
  return (
    <div className="space-y-2">
      <p className="font-medium text-slate-800">{title}</p>
      {detail && <p className="text-sm text-slate-500">{detail}</p>}
      {kind === 'completed' && <p className="text-sm text-teal-700">You’re all caught up. Historical records remain available.</p>}
      {actionLabel && onAction && <button type="button" onClick={onAction} className="font-semibold text-teal-700 underline">{actionLabel}</button>}
    </div>
  );
}
