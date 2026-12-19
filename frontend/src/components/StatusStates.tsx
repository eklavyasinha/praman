import { AlertCircle, Inbox, RefreshCw } from 'lucide-react';
import { motion } from 'motion/react';
import { EASE_OUT_EXPO } from './MotionPrimitives';

export function LoadingState({ label = 'Loading records...' }: { label?: string }) {
  return (
    <div className="space-y-4 py-8" role="status" aria-live="polite">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="skeleton-shimmer relative h-24 overflow-hidden rounded-3xl border border-[#E1E6E6] bg-white"
          />
        ))}
      </div>
      <div className="skeleton-shimmer relative h-52 overflow-hidden rounded-3xl border border-[#E1E6E6] bg-white" />
      <p className="text-center text-xs font-medium text-[#5A6D72]">{label}</p>
    </div>
  );
}

export function ErrorState({
  title = 'Could not load this view',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
      className="rounded-3xl border border-[#FECDD3] bg-[#FFF1F2] p-6 text-sm"
      role="alert"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#BE123C]" />
        <div className="flex-1">
          <h3 className="font-semibold text-[#0F2329]">{title}</h3>
          <p className="mt-1 text-[#4B5D60]">{message}</p>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="slate-pill-secondary mt-4 px-4 py-2 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry request
            </button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

export function EmptyState({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: React.ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985, y: 8 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT_EXPO }}
      className="slate-card flex flex-col items-center justify-center px-6 py-16 text-center"
    >
      <motion.div
        animate={{ y: [0, -3, 0] }}
        transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
        className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3F5F5] text-[#4B5D60] shadow-soft"
      >
        <Inbox className="h-5 w-5" />
      </motion.div>
      <h3 className="mt-4 text-base font-semibold text-[#0F2329]">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-[#4B5D60]">{message}</p>
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}
