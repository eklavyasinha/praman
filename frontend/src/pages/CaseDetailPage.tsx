import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  AlertTriangle,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../lib/api';
import {
  actionLabel,
  caseStatusLabel,
  formatBytes,
  formatDateOnly,
  formatDateTimeIst,
  formatInrFromPaise,
  routeShortLabel,
} from '../lib/format';
import { ErrorState, LoadingState } from '../components/StatusStates';
import { EASE_OUT_EXPO, ProgressBar, TiltSurface } from '../components/MotionPrimitives';
import type { CaseDetail } from '../types/api';

type CaseTab = 'notice' | 'matching' | 'checklist' | 'timeline' | 'report';

const FIELD_LABELS: Record<string, string> = {
  document_type: 'Document type',
  notice_date: 'Notice date (YYYY-MM-DD)',
  hold_date: 'Hold / lien date (YYYY-MM-DD)',
  amount: 'Disputed amount (INR)',
  upi_ref: 'UPI or transaction reference',
  invoice_number: 'Invoice number',
  merchant_name: 'Merchant / business name',
  issuing_entity: 'Issuing entity / bank',
  notice_reference: 'Notice reference number',
  stated_deadline: 'Stated deadline in notice',
};

const ROUTE_OPTIONS: Array<{
  value: 'ROUTE_A_MHA_NCRP' | 'ROUTE_B_RBI_DEBIT_HOLD' | 'UNKNOWN';
  label: string;
  desc: string;
}> = [
  {
    value: 'ROUTE_A_MHA_NCRP',
    label: 'A — Police / investigating-authority-linked hold',
    desc: 'MHA / I4C NCRP-CFCFRMS SOP (02 January 2026).',
  },
  {
    value: 'ROUTE_B_RBI_DEBIT_HOLD',
    label: 'B — Bank-initiated debit hold (RBI 2026)',
    desc: 'RBI KYC Second Amendment Directions, 2026 (mandatory 1 July 2027, or earlier bank adoption).',
  },
  {
    value: 'UNKNOWN',
    label: 'C — Unknown or insufficient information',
    desc: 'Hold off on calculating deadlines until confirmed with the bank.',
  },
];

export function CaseDetailPage() {
  const { caseId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<CaseTab>('notice');
  const [selectedRoute, setSelectedRoute] = useState<
    'ROUTE_A_MHA_NCRP' | 'ROUTE_B_RBI_DEBIT_HOLD' | 'UNKNOWN'
  >('UNKNOWN');
  const [editedFields, setEditedFields] = useState<Record<string, string>>({});
  const [timelineInputs, setTimelineInputs] = useState({
    hold_date: '',
    notice_date: '',
    explanation_submitted_date: '',
    police_reference_date: '',
    grievance_submitted_date: '',
    rbi_early_adopted: 'unknown' as 'yes' | 'no' | 'unknown',
    edd_satisfied: 'unknown' as 'yes' | 'no' | 'unknown',
    continuation_direction_received: 'unknown' as 'yes' | 'no' | 'unknown',
    delivery_applicable: true,
  });
  const [docKind, setDocKind] = useState('invoice');
  const [previewReportId, setPreviewReportId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const { data: config } = useQuery({
    queryKey: ['public-config'],
    queryFn: api.getConfig,
    staleTime: 5 * 60 * 1000,
  });

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['case-detail', caseId],
    queryFn: () => api.getCaseDetail(caseId),
    enabled: Boolean(caseId),
  });

  useEffect(() => {
    if (!data) return;
    const c = data.case;
    const nextRoute = (
      c.classification_confirmed ? c.route : c.suggested_route
    ) as 'ROUTE_A_MHA_NCRP' | 'ROUTE_B_RBI_DEBIT_HOLD' | 'UNKNOWN';
    setSelectedRoute(nextRoute || 'UNKNOWN');

    const noticeExt =
      data.extractions.find((e) => e.document_id === c.notice_document_id) ?? data.extractions[0];
    if (noticeExt) {
      const merged: Record<string, string> = {};
      for (const k of Object.keys(FIELD_LABELS)) {
        merged[k] = noticeExt.reviewed_fields[k] ?? noticeExt.fields[k]?.value ?? '';
      }
      setEditedFields(merged);
    }

    setTimelineInputs({
      hold_date: c.hold_date ?? '',
      notice_date: c.notice_date ?? '',
      explanation_submitted_date: c.explanation_submitted_date ?? '',
      police_reference_date: c.police_reference_date ?? '',
      grievance_submitted_date: c.grievance_submitted_date ?? '',
      rbi_early_adopted: c.rbi_early_adopted ?? 'unknown',
      edd_satisfied: c.edd_satisfied ?? 'unknown',
      continuation_direction_received: c.continuation_direction_received ?? 'unknown',
      delivery_applicable: c.delivery_applicable,
    });

    if (data.reports.length > 0 && !previewReportId) {
      setPreviewReportId(data.reports[0].id);
    }
  }, [data, previewReportId]);

  const invalidateCase = () => {
    queryClient.invalidateQueries({ queryKey: ['case-detail', caseId] });
    queryClient.invalidateQueries({ queryKey: ['cases'] });
    queryClient.invalidateQueries({ queryKey: ['overview'] });
    queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
    queryClient.invalidateQueries({ queryKey: ['payments'] });
  };

  const classifyMutation = useMutation({
    mutationFn: () => api.classifyCase(caseId, selectedRoute, true),
    onSuccess: () => {
      setBanner({ kind: 'success', text: 'Classification confirmed and timeline recalculated.' });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const extractionMutation = useMutation({
    mutationFn: (documentId: string) =>
      api.saveExtractionReview(caseId, {
        document_id: documentId,
        reviewed_fields: editedFields,
        mark_reviewed: true,
      }),
    onSuccess: () => {
      setBanner({
        kind: 'success',
        text: 'Reviewed fields saved. Matching candidates and mismatches refreshed.',
      });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const analyzeAiMutation = useMutation({
    mutationFn: (useExternalAi: boolean) => api.analyzeCase(caseId, useExternalAi),
    onSuccess: () => {
      setBanner({ kind: 'success', text: 'Analysis completed. Review extracted values below.' });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const matchMutation = useMutation({
    mutationFn: ({ paymentId, action }: { paymentId: string; action: 'confirm' | 'reject' }) =>
      api.actOnMatch(caseId, paymentId, action),
    onSuccess: (_res, vars) => {
      setBanner({
        kind: 'success',
        text:
          vars.action === 'confirm'
            ? 'Payment match confirmed and linked to this case.'
            : 'Candidate match rejected.',
      });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const updateTimelineMutation = useMutation({
    mutationFn: () => api.updateCase(caseId, timelineInputs),
    onSuccess: () => {
      setBanner({ kind: 'success', text: 'Timeline dates and applicability updated.' });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const checklistToggleMutation = useMutation({
    mutationFn: ({ itemKey, reviewed }: { itemKey: string; reviewed: boolean }) =>
      api.toggleChecklistReviewed(caseId, itemKey, reviewed),
    onMutate: async ({ itemKey, reviewed }) => {
      await queryClient.cancelQueries({ queryKey: ['case-detail', caseId] });
      const prev = queryClient.getQueryData<CaseDetail>(['case-detail', caseId]);
      if (prev) {
        queryClient.setQueryData<CaseDetail>(['case-detail', caseId], {
          ...prev,
          checklist: {
            ...prev.checklist,
            items: prev.checklist.items.map((it) =>
              it.key === itemKey ? { ...it, reviewed } : it
            ),
          },
        });
      }
      return { prev };
    },
    onError: (err: Error, _vars, ctx) => {
      if (ctx?.prev) {
        queryClient.setQueryData(['case-detail', caseId], ctx.prev);
      }
      setBanner({ kind: 'error', text: `Could not update item (${err.message}). Reverted.` });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['case-detail', caseId] });
    },
  });

  const uploadDocMutation = useMutation({
    mutationFn: (file: File) => api.uploadCaseDocument(caseId, file, docKind),
    onSuccess: (doc) => {
      setBanner({ kind: 'success', text: `Attached ${doc.original_name}.` });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const deleteDocMutation = useMutation({
    mutationFn: (docId: string) => api.deleteDocument(docId),
    onSuccess: () => {
      setBanner({ kind: 'success', text: 'Document removed.' });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const reportMutation = useMutation({
    mutationFn: () => api.generateReport(caseId),
    onSuccess: (report) => {
      setPreviewReportId(report.id);
      setActiveTab('report');
      setBanner({ kind: 'success', text: `Evidence pack PDF generated (${formatBytes(report.size)}).` });
      invalidateCase();
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  const deleteCaseMutation = useMutation({
    mutationFn: () => api.deleteCase(caseId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cases'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
      navigate('/cases');
    },
    onError: (err: Error) => setBanner({ kind: 'error', text: err.message }),
  });

  if (isLoading) return <LoadingState label="Loading case workspace..." />;
  if (isError || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Case not found.'}
        onRetry={() => refetch()}
      />
    );
  }

  const {
    case: c,
    linked_payment,
    documents,
    extractions,
    match_candidates,
    mismatches,
    checklist,
    timeline,
    reports,
    activity,
  } = data;

  const noticeDoc =
    documents.find((d) => d.id === c.notice_document_id) ??
    documents.find((d) => d.kind === 'notice');
  const noticeExt =
    extractions.find((e) => e.document_id === c.notice_document_id) ?? extractions[0];
  const canUseExternalAi = Boolean(config?.ai.configured && config?.ai.external_consent);

  const filteredWarnings = (noticeExt?.warnings ?? []).filter(
    (w) => !(noticeExt?.is_sample_analysis && w.includes('Pre-recorded sample analysis'))
  );

  const tabs: Array<{ id: CaseTab; label: string; done: boolean; badge?: string }> = [
    {
      id: 'notice',
      label: 'Notice & extraction',
      done: Boolean(c.classification_confirmed && noticeExt?.reviewed),
    },
    {
      id: 'matching',
      label: 'Match & mismatches',
      done: Boolean(linked_payment),
      badge: mismatches.length > 0 ? String(mismatches.length) : undefined,
    },
    {
      id: 'checklist',
      label: 'Checklist & files',
      done: checklist.present_count === checklist.total_count,
      badge: `${checklist.present_count}/${checklist.total_count}`,
    },
    {
      id: 'timeline',
      label: 'Timeline',
      done: timeline.milestones.some((m) => Boolean(m.due_at)),
    },
    {
      id: 'report',
      label: 'Evidence pack PDF',
      done: reports.length > 0,
      badge: reports.length > 0 ? String(reports.length) : undefined,
    },
  ];

  return (
    <div className="min-w-0 space-y-6">
      {/* Compact Persistent Case Header */}
      <div>
        <Link to="/cases" className="text-xs font-semibold text-[#1769FF] hover:underline">
          ← Back to cases
        </Link>

        <div className="mt-3 flex flex-col justify-between gap-4 border-b border-[#E1E6E6] pb-6 lg:flex-row lg:items-end">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-mono text-2xl font-semibold tracking-tight text-[#0F2329] sm:text-3xl">
                {c.id}
              </h1>
              <span className="rounded-full bg-[#EFF5FF] px-3 py-0.5 text-xs font-semibold text-[#1769FF]">
                {caseStatusLabel(c.status)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#4B5D60]">
              <span>{routeShortLabel(c.route)}</span>
              <span>
                Disputed:{' '}
                <strong className="font-semibold tabular-nums text-[#0F2329]">
                  {formatInrFromPaise(c.disputed_amount_paise)}
                </strong>
              </span>
              <span>
                Evidence: <strong className="font-semibold text-[#0F2329]">{checklist.summary_label}</strong>
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete case ${c.id} and its attached files?`)) {
                  deleteCaseMutation.mutate();
                }
              }}
              className="slate-pill-ghost py-2 text-xs text-[#4B5D60] hover:bg-[#FFF1F2] hover:text-[#B91C1C]"
            >
              Delete case
            </button>
            <button
              type="button"
              disabled={reportMutation.isPending}
              onClick={() => reportMutation.mutate()}
              className="slate-pill-primary px-5 py-2.5 text-xs"
            >
              <FileDown className="h-4 w-4" />
              {reportMutation.isPending ? 'Generating PDF...' : 'Generate evidence pack PDF'}
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Pill Workflow Tabs */}
      <div className="overflow-x-auto pb-1">
        <div
          className="inline-flex min-w-max gap-1 rounded-full border border-[#E1E6E6] bg-white p-1.5"
          role="tablist"
          aria-label="Case workflow stages"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`relative flex items-center gap-2 rounded-full px-4 py-2 text-[13px] font-semibold transition ${
                  active ? 'text-white' : 'text-[#4B5D60] hover:text-[#0F2329]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="case-tab-underline"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full bg-[#0F2329]"
                  />
                )}
                <span
                  className={`relative z-10 flex h-4 w-4 items-center justify-center rounded-full ${
                    tab.done
                      ? 'bg-[#16A36A] text-white'
                      : active
                        ? 'bg-[#BCEBF2] text-[#0F2329]'
                        : 'bg-[#E7EBEB] text-[#64748B]'
                  }`}
                >
                  {tab.done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                </span>
                <span className="relative z-10">{tab.label}</span>
                {tab.badge && (
                  <span
                    className={`relative z-10 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                      active ? 'bg-white/15 text-white' : 'bg-[#E7EBEB] text-[#0F2329]'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {banner && (
        <div
          className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
            banner.kind === 'error'
              ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]'
              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
          }`}
          role={banner.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* STAGE 1: NOTICE & EXTRACTION */}
      <AnimatePresence mode="wait">
      {activeTab === 'notice' && (
        <motion.div
          key="tab-notice"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="space-y-8"
        >
          <div className="grid min-w-0 gap-8 lg:grid-cols-12">
            {/* Classification */}
            <section className="slate-card min-w-0 space-y-4 p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0F2329]">Notice classification</h2>
                <span
                  className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                    c.classification_confirmed
                      ? 'bg-[#ECFDF5] text-[#16A36A]'
                      : 'border border-[#E5C13B] bg-[#FEF9E3] text-[#7A5908]'
                  }`}
                >
                  {c.classification_confirmed
                    ? 'Confirmed'
                    : `Suggested (${c.classification_confidence})`}
                </span>
              </div>

              <p className="break-words text-xs leading-relaxed text-[#4B5D60]">{c.classification_reason}</p>

              {c.classification_phrases.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {c.classification_phrases.map((phrase) => (
                    <span
                      key={phrase}
                      className="rounded-lg border border-[#E1E6E6] bg-[#F3F5F5] px-2.5 py-0.5 font-mono text-[11px] text-[#0F2329]"
                    >
                      {phrase}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                {ROUTE_OPTIONS.map((opt) => (
                  <label
                    key={opt.value}
                    className={`flex min-w-0 cursor-pointer items-start gap-3 rounded-2xl border p-3.5 text-xs transition ${
                      selectedRoute === opt.value
                        ? 'border-[#1769FF] bg-[#EFF5FF]/70'
                        : 'border-[#E1E6E6] bg-white hover:border-[#0F2329]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="notice-route"
                      checked={selectedRoute === opt.value}
                      onChange={() => setSelectedRoute(opt.value)}
                      className="mt-0.5 shrink-0 accent-[#1769FF]"
                    />
                    <div className="min-w-0 flex-1 break-words">
                      <div className="font-semibold text-[#0F2329]">{opt.label}</div>
                      <div className="mt-0.5 text-[#4B5D60]">{opt.desc}</div>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={classifyMutation.isPending}
                  onClick={() => classifyMutation.mutate()}
                  className="slate-pill-primary px-5 py-2 text-xs"
                >
                  {classifyMutation.isPending ? 'Saving...' : 'Confirm classification'}
                </button>
                {noticeDoc && (
                  <a
                    href={api.documentDownloadUrl(noticeDoc.id, false)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769FF] hover:underline"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download PDF
                  </a>
                )}
              </div>
            </section>

            {/* Inline Document Preview */}
            <section className="slate-card flex min-w-0 flex-col p-6 lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-[#0F2329]">Notice preview</h2>
                {noticeDoc && (
                  <a
                    href={api.documentDownloadUrl(noticeDoc.id, true)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#1769FF] hover:underline"
                  >
                    Open full screen
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              {noticeDoc ? (
                <div className="mt-3 flex-1">
                  <p className="mb-2.5 truncate font-mono text-[11px] text-[#64748B]">
                    {noticeDoc.original_name} ({formatBytes(noticeDoc.size)}, sha256{' '}
                    {noticeDoc.sha256.slice(0, 12)}…)
                  </p>
                  {noticeDoc.mime === 'application/pdf' ? (
                    <div className="overflow-hidden rounded-2xl border border-[#E1E6E6] bg-[#F3F5F5]">
                      <iframe
                        title="Hold notice PDF preview"
                        src={`${api.documentDownloadUrl(noticeDoc.id, true)}#view=FitH&navpanes=0`}
                        className="block h-[340px] w-full border-0"
                      />
                    </div>
                  ) : (
                    <img
                      src={api.documentDownloadUrl(noticeDoc.id, true)}
                      alt="Uploaded hold notice preview"
                      className="max-h-[340px] w-full rounded-2xl border border-[#E1E6E6] bg-[#F3F5F5] object-contain"
                    />
                  )}
                </div>
              ) : (
                <p className="mt-4 text-xs text-[#4B5D60]">No notice document attached.</p>
              )}
            </section>
          </div>

          {/* Extraction Review Form */}
          <section className="slate-card p-6">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
              <div>
                <h2 className="text-base font-semibold text-[#0F2329]">
                  Extracted fields review
                </h2>
                <p className="mt-1 text-xs text-[#4B5D60]">
                  {noticeExt?.is_sample_analysis ? (
                    <strong className="font-semibold text-[#9A6700]">
                      Pre-recorded sample analysis — not processed by an AI model.
                    </strong>
                  ) : noticeExt?.provider === 'gemini' || noticeExt?.provider === 'openai' ? (
                    `Processed via ${noticeExt.provider}. Verify every value against the document.`
                  ) : (
                    'Manual entry mode. Enter details directly from your notice.'
                  )}
                </p>
              </div>
              {config?.ai.configured && (
                <button
                  type="button"
                  disabled={!canUseExternalAi || analyzeAiMutation.isPending}
                  onClick={() => analyzeAiMutation.mutate(true)}
                  className="slate-pill-secondary px-4 py-2 text-xs"
                >
                  {canUseExternalAi
                    ? `Re-run with ${config.ai.provider_label}`
                    : 'Enable AI consent in Privacy & Data'}
                </button>
              )}
            </div>

            {filteredWarnings.length > 0 && (
              <div className="mt-4 space-y-2">
                {filteredWarnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-start gap-2 rounded-2xl border border-[#E5C13B] bg-[#FEF9E3] px-4 py-2.5 text-xs text-[#7A5908]"
                  >
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {noticeExt && (
              <form
                className="mt-5"
                onSubmit={(e) => {
                  e.preventDefault();
                  extractionMutation.mutate(noticeExt.document_id);
                }}
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {Object.entries(FIELD_LABELS).map(([key, label]) => {
                    const rawField = noticeExt.fields[key];
                    const conf = rawField?.confidence ?? 0;
                    return (
                      <div key={key}>
                        <div className="flex items-center justify-between gap-2">
                          <label htmlFor={`ext-${key}`} className="text-xs font-semibold text-[#0F2329]">
                            {label}
                          </label>
                          {conf > 0 && (
                            <span className="font-mono text-[11px] font-semibold text-[#16A36A]">
                              {Math.round(conf * 100)}%
                            </span>
                          )}
                        </div>
                        <input
                          id={`ext-${key}`}
                          type="text"
                          value={editedFields[key] ?? ''}
                          onChange={(e) =>
                            setEditedFields((prev) => ({ ...prev, [key]: e.target.value }))
                          }
                          className="input-field mt-1 py-2 text-xs"
                        />
                        {rawField?.source_ref && (
                          <p className="mt-0.5 truncate text-[11px] text-[#5A6D72]">
                            {rawField.source_ref}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#E1E6E6] pt-4">
                  <span className="text-xs text-[#4B5D60]">
                    Review status:{' '}
                    <strong
                      className={
                        noticeExt.reviewed ? 'text-[#16A36A]' : 'text-[#9A6700]'
                      }
                    >
                      {noticeExt.reviewed ? 'Reviewed by merchant' : 'Pending merchant review'}
                    </strong>
                  </span>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={extractionMutation.isPending}
                      className="slate-pill-primary px-5 py-2 text-xs"
                    >
                      {extractionMutation.isPending ? 'Saving...' : 'Save reviewed fields'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('matching')}
                      className="slate-pill-secondary px-4 py-2 text-xs"
                    >
                      Continue to matching
                    </button>
                  </div>
                </div>
              </form>
            )}
          </section>
        </motion.div>
      )}

      {/* STAGE 2: MATCHING & MISMATCHES */}
      {activeTab === 'matching' && (
        <motion.div
          key="tab-matching"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="grid gap-8 lg:grid-cols-12"
        >
          <section className="space-y-4 lg:col-span-7">
            <div className="px-1">
              <h2 className="text-base font-semibold text-[#0F2329]">Transaction matching</h2>
              <p className="mt-1 text-xs text-[#4B5D60]">
                Checks exact UPI reference, then transaction ID, then same amount within 24 hours. Possible matches are never auto-confirmed.
              </p>
            </div>

            {linked_payment && (
              <div className="rounded-3xl border border-[#A7F3D0] bg-[#ECFDF5] p-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#16A36A]">
                    Confirmed linked payment
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      matchMutation.mutate({ paymentId: linked_payment.id, action: 'reject' })
                    }
                    className="text-xs font-semibold text-[#B91C1C] hover:underline"
                  >
                    Unlink
                  </button>
                </div>
                <Link
                  to={`/payments/${linked_payment.id}`}
                  className="mt-1.5 block font-mono text-sm font-semibold text-[#0F2329] hover:text-[#1769FF]"
                >
                  {linked_payment.upi_ref}
                </Link>
                <p className="mt-0.5 text-xs text-[#065F46]">
                  {formatInrFromPaise(linked_payment.amount_paise)},{' '}
                  {formatDateTimeIst(linked_payment.paid_at)}, {linked_payment.payer_hint_masked}
                </p>
              </div>
            )}

            {match_candidates.length === 0 ? (
              <div className="slate-card p-6 text-xs text-[#4B5D60]">
                No candidate payments matched the current notice fields. Double-check the UPI reference, amount, and date in Notice & extraction.
              </div>
            ) : (
              <ul className="slate-card divide-y divide-[#E1E6E6] overflow-hidden">
                {match_candidates.map((cand) => (
                  <li key={cand.payment.id} className="p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-[#0F2329]">
                        {cand.payment.upi_ref}
                      </span>
                      <span
                        className={`rounded-full px-3 py-0.5 text-[11px] font-semibold ${
                          cand.match_type === 'POSSIBLE_AMOUNT_24H'
                            ? 'border border-[#E5C13B] bg-[#FEF9E3] text-[#7A5908]'
                            : 'bg-[#EFF5FF] text-[#1769FF]'
                        }`}
                      >
                        {cand.match_type === 'POSSIBLE_AMOUNT_24H'
                          ? 'Possible match'
                          : 'Exact reference'}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs font-medium text-[#0F2329]">
                      {formatInrFromPaise(cand.payment.amount_paise)},{' '}
                      {formatDateTimeIst(cand.payment.paid_at)}, {cand.payment.payer_hint_masked}
                    </p>
                    <p className="mt-1 text-xs text-[#4B5D60]">{cand.explanation}</p>
                    {!cand.is_currently_linked && (
                      <div className="mt-3.5 flex gap-2.5">
                        <button
                          type="button"
                          disabled={matchMutation.isPending}
                          onClick={() =>
                            matchMutation.mutate({ paymentId: cand.payment.id, action: 'confirm' })
                          }
                          className="slate-pill-primary px-4 py-1.5 text-xs"
                        >
                          Confirm match
                        </button>
                        <button
                          type="button"
                          disabled={matchMutation.isPending}
                          onClick={() =>
                            matchMutation.mutate({ paymentId: cand.payment.id, action: 'reject' })
                          }
                          className="slate-pill-secondary px-4 py-1.5 text-xs text-[#4B5D60]"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-4 lg:col-span-5">
            <h2 className="px-1 text-base font-semibold text-[#0F2329]">
              Detected mismatches ({mismatches.length})
            </h2>
            {mismatches.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-3xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 text-xs text-[#065F46]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#16A36A]" />
                <span>No deterministic mismatches detected across linked records.</span>
              </div>
            ) : (
              <ul className="divide-y divide-[#E5C13B]/50 overflow-hidden rounded-3xl border border-[#E5C13B] bg-[#FEF9E3]">
                {mismatches.map((m, idx) => (
                  <li key={`${m.kind}-${idx}`} className="p-5 text-xs">
                    <div className="font-semibold text-[#7A5908]">{m.title}</div>
                    <dl className="mt-3 grid grid-cols-2 gap-3">
                      <div>
                        <dt className="text-[11px] font-semibold text-[#7A5908]/85">
                          Expected ({m.expected_source})
                        </dt>
                        <dd className="mt-0.5 font-medium text-[#0F2329]">{m.expected_value}</dd>
                      </div>
                      <div>
                        <dt className="text-[11px] font-semibold text-[#7A5908]/85">
                          Found ({m.found_source})
                        </dt>
                        <dd className="mt-0.5 font-semibold text-[#9A6700]">{m.found_value}</dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setActiveTab('checklist')}
                className="slate-pill-secondary px-4 py-2 text-xs"
              >
                Continue to checklist and files
              </button>
            </div>
          </section>
        </motion.div>
      )}

      {/* STAGE 3: CHECKLIST & SUPPORTING FILES */}
      {activeTab === 'checklist' && (
        <motion.div
          key="tab-checklist"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="grid gap-8 lg:grid-cols-12"
        >
          <section className="slate-card p-6 lg:col-span-6">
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

            <ul className="mt-4 divide-y divide-[#E1E6E6]">
              {checklist.items.map((item) => (
                <li
                  key={item.key}
                  className="flex items-start justify-between gap-4 py-3.5 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    {item.present ? (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A36A]" />
                    ) : (
                      <Circle className="mt-0.5 h-4 w-4 shrink-0 text-[#CBD5D5]" />
                    )}
                    <div>
                      <div
                        className={
                          item.present ? 'font-semibold text-[#0F2329]' : 'font-medium text-[#4B5D60]'
                        }
                      >
                        {item.label}
                        {!item.applicable && ' (N/A)'}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#64748B]">{item.detail}</p>
                    </div>
                  </div>
                  <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[11px] text-[#4B5D60]">
                    <input
                      type="checkbox"
                      checked={item.reviewed}
                      onChange={(e) =>
                        checklistToggleMutation.mutate({
                          itemKey: item.key,
                          reviewed: e.target.checked,
                        })
                      }
                      className="accent-[#1769FF]"
                    />
                    Reviewed
                  </label>
                </li>
              ))}
            </ul>
            <p className="mt-4 border-t border-[#E1E6E6] pt-3 text-[11px] leading-relaxed text-[#64748B]">
              {checklist.disclaimer}
            </p>
          </section>

          <section className="slate-card p-6 lg:col-span-6">
            <h2 className="text-base font-semibold text-[#0F2329]">
              Supporting documents ({documents.length})
            </h2>
            <p className="mt-1 text-xs text-[#4B5D60]">
              Upload bills, receipts, or delivery acknowledgements (PDF, PNG, JPEG, max 5 MB).
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Case document type"
                value={docKind}
                onChange={(e) => setDocKind(e.target.value)}
                className="input-field w-auto rounded-full py-1.5 text-xs"
              >
                <option value="invoice">Invoice or bill</option>
                <option value="delivery">Delivery or pickup record</option>
                <option value="receipt">Payment receipt</option>
                <option value="other">Other record</option>
              </select>
              <label className="slate-pill-secondary cursor-pointer px-4 py-1.5 text-xs text-[#1769FF]">
                <UploadCloud className="h-3.5 w-3.5" />
                {uploadDocMutation.isPending ? 'Uploading...' : 'Attach document'}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  className="sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    if (f.size > 5 * 1024 * 1024) {
                      setBanner({ kind: 'error', text: 'File exceeds the 5 MB limit.' });
                      return;
                    }
                    uploadDocMutation.mutate(f);
                  }}
                />
              </label>
            </div>

            <ul className="mt-4 divide-y divide-[#E1E6E6]">
              {documents.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 py-3 text-xs">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 shrink-0 text-[#16A36A]" />
                      <span className="truncate font-semibold text-[#0F2329]">{d.original_name}</span>
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-[#5A6D72]">
                      {d.kind}, {formatBytes(d.size)}, sha256 {d.sha256.slice(0, 12)}…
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
                    {d.id !== c.notice_document_id && (
                      <button
                        type="button"
                        onClick={() => deleteDocMutation.mutate(d.id)}
                        className="rounded-full p-1.5 text-[#4B5D60] hover:bg-[#FFF1F2] hover:text-[#B91C1C]"
                        aria-label={`Delete ${d.original_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-[#E1E6E6] pt-4">
              <button
                type="button"
                onClick={() => setActiveTab('timeline')}
                className="slate-pill-secondary px-4 py-2 text-xs"
              >
                Continue to timeline
              </button>
            </div>
          </section>
        </motion.div>
      )}

      {/* STAGE 4: SOURCE-BACKED TIMELINE */}
      {activeTab === 'timeline' && (
        <motion.div
          key="tab-timeline"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="space-y-6"
        >
          <div className="flex flex-col justify-between gap-2 px-1 sm:flex-row sm:items-start">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-[#0F2329]">
                <CalendarClock className="h-4 w-4 text-[#1769FF]" />
                {timeline.process_name}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">
                {timeline.source_title}
                {timeline.relevant_section ? ` — ${timeline.relevant_section}` : ''}
                {timeline.effective_date ? `. Effective: ${timeline.effective_date}` : ''}
                {timeline.last_verified_date ? `. Verified: ${timeline.last_verified_date}` : ''}
              </p>
            </div>
            {timeline.source_url && (
              <a
                href={timeline.source_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[#1769FF] hover:underline"
              >
                Official source
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <form
            className={`slate-card grid gap-4 p-6 sm:grid-cols-2 ${
              c.route === 'ROUTE_B_RBI_DEBIT_HOLD' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
            }`}
            onSubmit={(e) => {
              e.preventDefault();
              updateTimelineMutation.mutate();
            }}
          >
            <div>
              <label htmlFor="tl-hold-date" className="text-[11px] font-semibold text-[#0F2329]">
                Hold / lien date
              </label>
              <input
                id="tl-hold-date"
                type="date"
                value={timelineInputs.hold_date}
                onChange={(e) => setTimelineInputs((p) => ({ ...p, hold_date: e.target.value }))}
                className="input-field mt-1 py-1.5 text-xs"
              />
            </div>
            <div>
              <label htmlFor="tl-grievance-date" className="text-[11px] font-semibold text-[#0F2329]">
                {c.route === 'ROUTE_B_RBI_DEBIT_HOLD'
                  ? 'Complaint / grievance date'
                  : 'Grievance logged date'}
              </label>
              <input
                id="tl-grievance-date"
                type="date"
                value={timelineInputs.grievance_submitted_date}
                onChange={(e) =>
                  setTimelineInputs((p) => ({ ...p, grievance_submitted_date: e.target.value }))
                }
                className="input-field mt-1 py-1.5 text-xs"
              />
            </div>

            {c.route === 'ROUTE_B_RBI_DEBIT_HOLD' && (
              <>
                <div>
                  <label htmlFor="tl-exp-date" className="text-[11px] font-semibold text-[#0F2329]">
                    Explanation submitted date
                  </label>
                  <input
                    id="tl-exp-date"
                    type="date"
                    value={timelineInputs.explanation_submitted_date}
                    onChange={(e) =>
                      setTimelineInputs((p) => ({
                        ...p,
                        explanation_submitted_date: e.target.value,
                      }))
                    }
                    className="input-field mt-1 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tl-pol-date" className="text-[11px] font-semibold text-[#0F2329]">
                    Police reference date
                  </label>
                  <input
                    id="tl-pol-date"
                    type="date"
                    value={timelineInputs.police_reference_date}
                    onChange={(e) =>
                      setTimelineInputs((p) => ({ ...p, police_reference_date: e.target.value }))
                    }
                    className="input-field mt-1 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="tl-early" className="text-[11px] font-semibold text-[#0F2329]">
                    Bank early-adopted 2026 RBI SOP?
                  </label>
                  <select
                    id="tl-early"
                    value={timelineInputs.rbi_early_adopted}
                    onChange={(e) =>
                      setTimelineInputs((p) => ({
                        ...p,
                        rbi_early_adopted: e.target.value as 'yes' | 'no' | 'unknown',
                      }))
                    }
                    className="input-field mt-1 py-1.5 text-xs"
                  >
                    <option value="unknown">Unknown / not confirmed</option>
                    <option value="yes">Yes — early adopted</option>
                    <option value="no">No — not yet adopted</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tl-edd" className="text-[11px] font-semibold text-[#0F2329]">
                    Bank EDD satisfied?
                  </label>
                  <select
                    id="tl-edd"
                    value={timelineInputs.edd_satisfied}
                    onChange={(e) =>
                      setTimelineInputs((p) => ({
                        ...p,
                        edd_satisfied: e.target.value as 'yes' | 'no' | 'unknown',
                      }))
                    }
                    className="input-field mt-1 py-1.5 text-xs"
                  >
                    <option value="unknown">Unknown</option>
                    <option value="yes">Yes</option>
                    <option value="no">No</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="tl-cont" className="text-[11px] font-semibold text-[#0F2329]">
                    Continuation direction received?
                  </label>
                  <select
                    id="tl-cont"
                    value={timelineInputs.continuation_direction_received}
                    onChange={(e) =>
                      setTimelineInputs((p) => ({
                        ...p,
                        continuation_direction_received: e.target.value as 'yes' | 'no' | 'unknown',
                      }))
                    }
                    className="input-field mt-1 py-1.5 text-xs"
                  >
                    <option value="unknown">Unknown</option>
                    <option value="no">No</option>
                    <option value="yes">Yes</option>
                  </select>
                </div>
              </>
            )}

            <div className="flex items-end">
              <button
                type="submit"
                disabled={updateTimelineMutation.isPending}
                className="slate-pill-primary w-full py-2.5 text-xs"
              >
                {updateTimelineMutation.isPending ? 'Updating...' : 'Recalculate timeline'}
              </button>
            </div>
          </form>

          {timeline.warnings.length > 0 && (
            <div className="space-y-2">
              {timeline.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2.5 rounded-2xl border border-[#E5C13B] bg-[#FEF9E3] px-4 py-3 text-xs leading-relaxed text-[#7A5908]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Editorial Vertical Timeline with animated rail draw & staggered milestone dots */}
          <div className="slate-card p-6">
            <ol className="relative ml-2 space-y-6 pl-6">
              <motion.span
                aria-hidden="true"
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                style={{ transformOrigin: 'top center' }}
                className="absolute bottom-2 left-0 top-2 w-px -translate-x-1/2 bg-[#CBD5D5]"
              />
              {timeline.milestones.map((m, idx) => (
                <motion.li
                  key={m.event_type}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: 0.28, delay: idx * 0.06, ease: EASE_OUT_EXPO }}
                  className="relative"
                >
                  <span
                    className={`absolute -left-6 top-1 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white ${
                      m.status === 'DONE'
                        ? 'bg-[#16A36A]'
                        : m.status === 'PASSED' || m.status === 'BLOCKED'
                          ? 'bg-[#B91C1C]'
                          : m.status === 'APPROACHING' || m.status === 'TODAY'
                            ? 'bg-[#E5B832]'
                            : 'bg-[#1769FF]'
                    }`}
                  />
                  <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
                    <div className="max-w-2xl">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-[#0F2329]">{m.label}</span>
                        {m.conditional && (
                          <span className="rounded-full bg-[#E7EBEB] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F2329]">
                            Conditional
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">{m.source_note}</p>
                    </div>
                    <div className="shrink-0 text-left sm:text-right">
                      <div className="text-sm font-semibold tabular-nums text-[#0F2329]">
                        {m.due_at ? formatDateOnly(m.due_at) : 'Unavailable'}
                      </div>
                      <span
                        className={`mt-1 inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          m.status === 'DONE'
                            ? 'bg-[#ECFDF5] text-[#16A36A]'
                            : m.status === 'PASSED' || m.status === 'BLOCKED'
                              ? 'bg-[#FFF1F2] text-[#B91C1C]'
                              : m.status === 'APPROACHING' || m.status === 'TODAY'
                                ? 'bg-[#FEF9E3] text-[#7A5908]'
                                : 'bg-[#EFF5FF] text-[#1769FF]'
                        }`}
                      >
                        {m.status}
                      </span>
                    </div>
                  </div>
                </motion.li>
              ))}
            </ol>
          </div>

          <p className="border-t border-[#E1E6E6] pt-4 text-[11px] leading-relaxed text-[#64748B]">
            {timeline.disclaimer}
          </p>
        </motion.div>
      )}

      {/* STAGE 5: EVIDENCE PACK PDF & ACTIVITY */}
      {activeTab === 'report' && (
        <motion.div
          key="tab-report"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
          className="space-y-8"
        >
          <div className="flex flex-col justify-between gap-3 px-1 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-semibold text-[#0F2329]">
                Evidence pack PDF ({reports.length})
              </h2>
              <p className="mt-0.5 text-xs text-[#4B5D60]">
                Server-side ReportLab PDF containing SHA-256 document hashes, origin labels, mismatches, and source-backed timelines.
              </p>
            </div>
            <button
              type="button"
              disabled={reportMutation.isPending}
              onClick={() => reportMutation.mutate()}
              className="slate-pill-primary shrink-0 px-5 py-2.5 text-xs"
            >
              {reportMutation.isPending ? 'Generating...' : 'Generate new PDF'}
            </button>
          </div>

          {reports.length === 0 ? (
            <TiltSurface maxTilt={2} sheen={false}>
              <div className="slate-card p-10 text-center text-xs text-[#4B5D60]">
                No evidence pack generated yet. Click “Generate new PDF” above to build a structured report for merchant review.
              </div>
            </TiltSurface>
          ) : (
            <div className="space-y-5">
              <ul className="slate-card divide-y divide-[#E1E6E6] overflow-hidden">
                {reports.map((rep) => (
                  <li
                    key={rep.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[#0F2329]">{rep.id}</span>
                      <span className="ml-3 text-[#64748B]">
                        {formatDateTimeIst(rep.generated_at)}, {formatBytes(rep.size)}, sha256{' '}
                        {rep.sha256.slice(0, 12)}…
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewReportId(rep.id)}
                        className="slate-pill-secondary px-3.5 py-1.5 text-[11px]"
                      >
                        Preview
                      </button>
                      <a
                        href={api.reportDownloadUrl(rep.id, false)}
                        className="slate-pill-primary px-3.5 py-1.5 text-[11px]"
                      >
                        <Download className="h-3 w-3" />
                        Download
                      </a>
                    </div>
                  </li>
                ))}
              </ul>

              {previewReportId && (
                <div className="slate-card overflow-hidden">
                  <div className="border-b border-[#E1E6E6] bg-[#F8FAFA] px-5 py-2.5 text-xs font-semibold text-[#0F2329]">
                    PDF preview ({previewReportId})
                  </div>
                  <iframe
                    title="Generated evidence pack PDF preview"
                    src={`${api.reportDownloadUrl(previewReportId, true)}#view=FitH&navpanes=0`}
                    className="block h-[560px] w-full border-0 bg-white"
                  />
                </div>
              )}
            </div>
          )}

          <details className="slate-card overflow-hidden">
            <summary className="cursor-pointer px-6 py-4 text-sm font-semibold text-[#0F2329]">
              Case activity history ({activity.length})
            </summary>
            <ul className="divide-y divide-[#E1E6E6] border-t border-[#E1E6E6] px-6">
              {activity.map((a) => (
                <li
                  key={a.id}
                  className="flex flex-col justify-between gap-1 py-3 text-xs sm:flex-row sm:items-center"
                >
                  <span className="font-semibold text-[#0F2329]">{actionLabel(a.action)}</span>
                  <span className="text-[11px] text-[#64748B]">
                    {formatDateTimeIst(a.created_at)}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  );
}
