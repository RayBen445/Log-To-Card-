import React, { useEffect, useState } from 'react';
import { CheckCircle2, Flag, Loader2, X } from 'lucide-react';
import { AppSelect } from './AppSelect';
import {
  apiSubmitReport,
  ReportReason,
  ReportTargetType,
} from '../services/cardRepository';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  targetType: ReportTargetType;
  targetId: string;
  targetLabel: string;
  serverToken?: string | null;
}

const REASON_OPTIONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'impersonation', label: 'Impersonation' },
  { value: 'harassment', label: 'Harassment or abuse' },
  { value: 'spam', label: 'Spam or scam' },
  { value: 'inappropriate', label: 'Inappropriate content' },
  { value: 'copyright', label: 'Copyright or stolen work' },
  { value: 'other', label: 'Other safety issue' },
];

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  onClose,
  targetType,
  targetId,
  targetLabel,
  serverToken,
}) => {
  const [reason, setReason] = useState<ReportReason>('spam');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('spam');
      setDetails('');
      setError(null);
      setSubmittedId(null);
      setSubmitting(false);
    }
  }, [open, targetType, targetId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const result = await apiSubmitReport(
        {
          targetType,
          targetId,
          reason,
          details: details.trim(),
        },
        serverToken
      );
      setSubmittedId(result.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not submit your report right now.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-[#27272A] dark:bg-[#121215]">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
              <Flag className="h-4 w-4" />
            </span>
            <div>
              <h2
                id="report-modal-title"
                className="text-sm font-semibold text-zinc-950 dark:text-white"
              >
                Report {targetLabel}
              </h2>
              <p className="text-[11px] text-zinc-500">
                Sent directly to our moderation team for review.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report dialog"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-[#27272A] dark:hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {submittedId ? (
          <div className="mt-5 space-y-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4 text-center">
            <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-600 dark:text-emerald-400" />
            <div>
              <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                Report submitted
              </p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                Thanks for helping keep LogToCard safe. Our team received your report and will review it shortly.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-9 items-center justify-center rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-[#09090B] cursor-pointer"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 space-y-3.5">
            <div>
              <label
                htmlFor="report-reason"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Reason
              </label>
              <AppSelect
                id="report-reason"
                menuTitle="Report reason"
                value={reason}
                onChange={(e) => setReason(e.target.value as ReportReason)}
                className="w-full min-h-10 rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
              >
                {REASON_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </AppSelect>
            </div>

            <div>
              <label
                htmlFor="report-details"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Details <span className="font-normal text-zinc-500">(optional)</span>
              </label>
              <textarea
                id="report-details"
                rows={3}
                maxLength={600}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Share anything that helps us review this report..."
                className="w-full rounded-lg border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-950 focus:border-zinc-950 focus:outline-none dark:border-[#3F3F46] dark:bg-[#09090B] dark:text-white dark:focus:border-white"
              />
              <div className="mt-1 text-right text-[11px] font-mono tabular-nums text-zinc-400">
                {details.length}/600
              </div>
            </div>

            {error && (
              <p
                role="alert"
                className="rounded-lg border border-red-500/25 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
              >
                {error}
              </p>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex min-h-9 items-center rounded-lg border border-zinc-200 px-3 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-[#3F3F46] dark:text-zinc-300 dark:hover:bg-zinc-800 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-red-600 px-4 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Submit report
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
