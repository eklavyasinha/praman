import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Circle,
  Download,
  FileText,
  Flag,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  actionLabel,
  caseStatusLabel,
  formatBytes,
  formatDateTimeIst,
  formatFlagCode,
  formatInrFromPaise,
  routeShortLabel,
} from '../lib/format';
import { ErrorState, LoadingState } from '../components/StatusStates';
import { QuickNoteModal } from '../components/QuickNoteModal';
import { ProgressBar } from '../components/MotionPrimitives';

export function PaymentDetailPage() {
  const { paymentId = '' } = useParams();
  const queryClient = useQueryClient();
  const [noteOpen, setNoteOpen] = useState(false);
  const [docKind, setDocKind] = useState('invoice');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['payment-detail', paymentId],
    queryFn: () => api.getPaymentDetail(paymentId),
    enabled: Boolean(paymentId),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['payment-detail', paymentId] });
    queryClient.invalidateQueries({ queryKey: ['payments'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
  };

  const flagMutation = useMutation({
    mutationFn: (manual_flag: boolean) => api.togglePaymentFlag(paymentId, manual_flag),
    onSuccess: (updated) => {
      setFeedback(
        updated.manual_flag
          ? 'Marked manually for additional documentation.'
          : 'Manual documentation mark removed.'
      );
      invalidateAll();
    },
    onError: (err: Error) => setUploadError(err.message),
  });

  const uploadMutation = useMutation({
    mutationFn: (file: File) => api.uploadPaymentDocument(paymentId, file, docKind),
    onSuccess: (doc) => {
      setUploadError(null);
      setFeedback(`Attached ${doc.original_name}.`);
      invalidateAll();
    },
    onError: (err: Error) => setUploadError(err.message),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) => api.deleteDocument(docId),
    onSuccess: () => {
      setFeedback('Document removed.');
      invalidateAll();
    },
    onError: (err: Error) => setUploadError(err.message),
  });

  const deleteNoteMutation = useMutation({
    mutationFn: (noteId: string) => api.deleteNote(noteId),
    onSuccess: () => {
      setFeedback('Note deleted.');
      invalidateAll();
    },
    onError: (err: Error) => setUploadError(err.message),
  });

  if (isLoading) return <LoadingState label="Loading payment record..." />;
  if (isError || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Payment not found.'}
        onRetry={() => refetch()}
      />
    );
  }

  const { payment, notes, documents, related_cases, checklist, activity } = data;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div>
        <Link to="/payments" className="text-xs font-semibold text-[#1769FF] hover:underline">
          ← Back to payments
        </Link>
        <div className="mt-3 flex flex-col justify-between gap-4 border-b border-[#E1E6E6] pb-6 sm:flex-row sm:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-3xl font-semibold tabular-nums tracking-[-0.03em] text-[#0F2329] sm:text-[36px]">
                {formatInrFromPaise(payment.amount_paise)}
              </h1>
              {payment.flagged && (
                <span className="rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-3 py-1 text-xs font-semibold text-[#7A5908]">
                  Worth a quick note
                </span>
              )}
            </div>
            <p className="mt-1.5 font-mono text-xs text-[#4B5D60]">{payment.upi_ref}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={flagMutation.isPending}
              onClick={() => flagMutation.mutate(!payment.manual_flag)}
              className="slate-pill-secondary px-4 py-2 text-xs"
            >
              <Flag className="h-3.5 w-3.5" />
              {payment.manual_flag ? 'Remove mark' : 'Mark for documentation'}
            </button>
            <button type="button" onClick={() => setNoteOpen(true)} className="slate-pill-primary px-5 py-2 text-xs">
              Add note
            </button>
          </div>
        </div>
      </div>

      {feedback && (
        <div
          className="flex items-center justify-between rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] px-4 py-3 text-xs text-[#065F46]"
          role="status"
        >
          <span>{feedback}</span>
          <button type="button" onClick={() => setFeedback(null)} className="font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Main Two-Column Hierarchy */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Column: Core Facts, Notes, Activity */}
        <div className="space-y-8 lg:col-span-7">
          <section className="slate-card p-6">
            <h2 className="text-base font-semibold text-[#0F2329]">Transaction details</h2>
            <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-[#E1E6E6] pt-5 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-[#64748B]">Date & time (IST)</dt>
                <dd className="mt-1 font-medium text-[#0F2329]">{formatDateTimeIst(payment.paid_at)}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Status</dt>
                <dd className="mt-1 font-semibold text-[#16A36A]">{payment.payment_status}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Payer (masked)</dt>
                <dd className="mt-1 font-mono text-[#0F2329]">{payment.payer_hint_masked}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Payment ID</dt>
                <dd className="mt-1 font-mono text-[#4B5D60]">{payment.id}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Record source</dt>
                <dd className="mt-1 text-[#0F2329]">
                  {payment.source === 'simulated_demo_event'
                    ? 'Simulated demo event'
                    : 'Seeded demo data'}
                </dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Stored value</dt>
                <dd className="mt-1 font-mono tabular-nums text-[#4B5D60]">
                  {payment.amount_paise} paise
                </dd>
              </div>
            </dl>

            {payment.flag_reasons.length > 0 && (
              <div className="mt-5 rounded-2xl border border-[#E5C13B] bg-[#FEF9E3] p-4">
                <h3 className="text-xs font-semibold text-[#7A5908]">
                  Why Praman suggests keeping a quick note
                </h3>
                <ul className="mt-2 space-y-2 text-xs">
                  {payment.flag_reasons.map((r) => (
                    <li key={r.code}>
                      <span className="text-[11px] font-semibold text-[#7A5908]">
                        {formatFlagCode(r.code)}
                      </span>
                      <p className="mt-0.5 text-[#5E4406]">{r.description}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="slate-card p-6">
            <div className="flex items-baseline justify-between">
              <h2 className="text-base font-semibold text-[#0F2329]">Merchant notes ({notes.length})</h2>
              <button
                type="button"
                onClick={() => setNoteOpen(true)}
                className="text-xs font-semibold text-[#1769FF] hover:underline"
              >
                Add note
              </button>
            </div>
            {notes.length === 0 ? (
              <p className="mt-4 border-t border-[#E1E6E6] pt-4 text-xs text-[#4B5D60]">
                No merchant note recorded yet. Adding one makes matching easier if a question arises later.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#E1E6E6] border-t border-[#E1E6E6]">
                {notes.map((n) => (
                  <li key={n.id} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {n.chips.map((c) => (
                          <span
                            key={c}
                            className="rounded-full bg-[#EFF5FF] px-3 py-0.5 text-[11px] font-semibold text-[#1769FF]"
                          >
                            {c}
                          </span>
                        ))}
                        {n.is_late && (
                          <span className="rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
                            Added later
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteNoteMutation.mutate(n.id)}
                        aria-label="Delete note"
                        className="rounded-full p-1.5 text-[#64748B] transition hover:bg-[#FFF1F2] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    {n.text && <p className="mt-2 text-sm text-[#0F2329]">{n.text}</p>}
                    <p className="mt-1.5 text-[11px] text-[#64748B]">
                      Recorded {formatDateTimeIst(n.created_at)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="slate-card p-6">
            <h2 className="text-base font-semibold text-[#0F2329]">Activity history</h2>
            {activity.length === 0 ? (
              <p className="mt-4 border-t border-[#E1E6E6] pt-4 text-xs text-[#4B5D60]">
                No changes recorded yet.
              </p>
            ) : (
              <ul className="mt-4 divide-y divide-[#E1E6E6] border-t border-[#E1E6E6]">
                {activity.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                    <span className="font-semibold text-[#0F2329]">{actionLabel(a.action)}</span>
                    <span className="shrink-0 text-[11px] text-[#64748B]">
                      {formatDateTimeIst(a.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Checklist, Supporting Docs, Related Cases */}
        <div className="space-y-6 lg:col-span-5">
          <section className="slate-card p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#0F2329]">Evidence checklist</h2>
              <span className="rounded-full bg-[#EFF5FF] px-3 py-0.5 text-xs font-semibold text-[#1769FF]">
                {checklist.summary_label}
              </span>
            </div>
            <ProgressBar
              current={checklist.present_count}
              total={checklist.total_count}
              tone="emerald"
              className="mt-3"
              label={checklist.summary_label}
            />
            <ul className="mt-4 space-y-3">
              {checklist.items.map((item) => (
                <li key={item.key} className="flex items-start gap-2.5 text-xs">
                  {item.present ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
                  ) : (
                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#CBD5D5]" />
                  )}
                  <div>
                    <span className={item.present ? 'font-semibold text-[#0F2329]' : 'text-[#4B5D60]'}>
                      {item.label}
                      {!item.applicable && ' (N/A)'}
                    </span>
                    <p className="text-[11px] text-[#64748B]">{item.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-[#E1E6E6] pt-3 text-[11px] leading-relaxed text-[#64748B]">
              {checklist.disclaimer}
            </p>
          </section>

          <section className="slate-card p-6">
            <h2 className="text-base font-semibold text-[#0F2329]">
              Supporting documents ({documents.length}/5)
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-2 sm:flex-nowrap">
              <select
                aria-label="Document type"
                value={docKind}
                onChange={(e) => setDocKind(e.target.value)}
                className="input-field min-w-0 flex-1 rounded-full py-1.5 text-xs"
              >
                <option value="invoice">Invoice or bill</option>
                <option value="receipt">Payment receipt</option>
                <option value="delivery">Delivery record</option>
                <option value="other">Other</option>
              </select>
              <label className="slate-pill-secondary shrink-0 cursor-pointer px-4 py-1.5 text-xs text-[#1769FF]">
                <UploadCloud className="h-3.5 w-3.5" />
                {uploadMutation.isPending ? 'Uploading...' : 'Attach file'}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  className="sr-only"
                  disabled={uploadMutation.isPending || documents.length >= 5}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (f.size > 5 * 1024 * 1024) {
                      setUploadError('File exceeds the 5 MB limit.');
                      return;
                    }
                    uploadMutation.mutate(f);
                  }}
                />
              </label>
            </div>

            {uploadError && (
              <div
                className="mt-3 flex items-start gap-2 rounded-2xl border border-[#FECDD3] bg-[#FFF1F2] px-3 py-2 text-xs text-[#9F1239]"
                role="alert"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#BE123C]" />
                <span>{uploadError}</span>
              </div>
            )}

            {documents.length === 0 ? (
              <p className="mt-4 text-xs text-[#4B5D60]">No files attached yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[#E1E6E6]">
                {documents.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-2 py-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-[#16A36A]" />
                        <span className="truncate font-semibold text-[#0F2329]">{d.original_name}</span>
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#64748B]">
                        {d.kind}, {formatBytes(d.size)}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <a
                        href={api.documentDownloadUrl(d.id, false)}
                        className="rounded-full p-1.5 text-[#4B5D60] hover:bg-[#F3F5F5] hover:text-[#0F2329]"
                        aria-label={`Download ${d.original_name}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => deleteDocMutation.mutate(d.id)}
                        aria-label={`Delete ${d.original_name}`}
                        className="rounded-full p-1.5 text-[#4B5D60] hover:bg-[#FFF1F2] hover:text-[#B91C1C]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="slate-card p-6">
            <h2 className="text-base font-semibold text-[#0F2329]">
              Related cases ({related_cases.length})
            </h2>
            {related_cases.length === 0 ? (
              <p className="mt-3 text-xs text-[#4B5D60]">
                No hold notice case is linked to this payment.
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[#E1E6E6]">
                {related_cases.map((c) => (
                  <li key={c.id} className="py-3">
                    <Link to={`/cases/${c.id}`} className="group block">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-semibold text-[#0F2329] group-hover:text-[#1769FF]">
                          {c.id}
                        </span>
                        <span className="rounded-full bg-[#EFF5FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1769FF]">
                          {caseStatusLabel(c.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#4B5D60]">{routeShortLabel(c.route)}</p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <QuickNoteModal
        payment={noteOpen ? payment : null}
        onClose={() => setNoteOpen(false)}
        onSaved={() => setFeedback('Quick note saved with server timestamp.')}
      />
    </div>
  );
}
