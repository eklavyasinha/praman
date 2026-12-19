import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, RotateCcw, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { actionLabel, formatDateTimeIst } from '../lib/format';
import { ErrorState, LoadingState } from '../components/StatusStates';

export function PrivacyDataPage() {
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const { data: settings, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['app-settings'],
    queryFn: api.getSettings,
  });

  const { data: publicConfig } = useQuery({
    queryKey: ['public-config'],
    queryFn: api.getConfig,
    staleTime: 60_000,
  });

  const { data: auditData } = useQuery({
    queryKey: ['audit-log'],
    queryFn: () => api.getAuditLog(25),
  });

  const consentMutation = useMutation({
    mutationFn: (granted: boolean) =>
      api.updateSettings({
        ai_external_consent: granted,
        ai_consent_provider: granted && settings?.ai_provider ? settings.ai_provider : null,
      }),
    onSuccess: (updated) => {
      setMessage({
        kind: 'success',
        text: updated.ai_external_consent
          ? 'External AI consent recorded. You can withdraw it anytime.'
          : 'External AI consent withdrawn. Documents stay strictly local.',
      });
      queryClient.invalidateQueries({ queryKey: ['app-settings'] });
      queryClient.invalidateQueries({ queryKey: ['public-config'] });
      queryClient.invalidateQueries({ queryKey: ['audit-log'] });
    },
    onError: (err: Error) => setMessage({ kind: 'error', text: err.message }),
  });

  const resetMutation = useMutation({
    mutationFn: api.resetDemo,
    onSuccess: (res) => {
      setMessage({ kind: 'success', text: res.message });
      queryClient.invalidateQueries();
    },
    onError: (err: Error) => setMessage({ kind: 'error', text: err.message }),
  });

  if (isLoading) return <LoadingState label="Loading privacy controls..." />;
  if (isError || !settings) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load settings.'}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F2329] sm:text-[34px]">
          Privacy & Data
        </h1>
        <p className="mt-1.5 text-sm text-[#4B5D60]">
          Control external AI consent, inspect local storage paths, review recent audit events, or reset Sample Mobile Store.
        </p>
      </div>

      {message && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs ${
            message.kind === 'error'
              ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#9F1239]'
              : 'border-[#A7F3D0] bg-[#ECFDF5] text-[#065F46]'
          }`}
          role={message.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{message.text}</span>
          <button
            type="button"
            onClick={() => setMessage(null)}
            className="font-semibold hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Structured settings rows */}
      <div className="slate-card divide-y divide-[#E1E6E6] overflow-hidden">
        <section className="grid gap-4 p-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F2329]">
              <ShieldCheck className="h-4 w-4 text-[#1769FF]" />
              External AI consent
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">
              Documents are never sent externally without explicit consent.
            </p>
          </div>
          <div className="space-y-3 md:col-span-8">
            <p className="text-sm text-[#0F2329]">
              Configured provider:{' '}
              <strong className="font-semibold text-[#0F2329]">{settings.ai_provider_label}</strong>.
              Document contents are treated strictly as untrusted data with zero model tool access.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                disabled={consentMutation.isPending}
                onClick={() => consentMutation.mutate(!settings.ai_external_consent)}
                className={
                  settings.ai_external_consent
                    ? 'slate-pill-secondary border-[#FECDD3] px-4 py-2 text-xs text-[#B91C1C] hover:bg-[#FFF1F2]'
                    : 'slate-pill-primary px-5 py-2 text-xs'
                }
              >
                {settings.ai_external_consent
                  ? 'Revoke external AI consent'
                  : 'Grant external AI consent'}
              </button>
              <span className="text-xs text-[#4B5D60]">
                Current status:{' '}
                <strong
                  className={settings.ai_external_consent ? 'text-[#16A36A]' : 'text-[#9A6700]'}
                >
                  {settings.ai_external_consent
                    ? 'Consent granted'
                    : 'Local only (no external uploads)'}
                </strong>
              </span>
            </div>
            {settings.ai_consent_updated_at && (
              <p className="text-[11px] text-[#64748B]">
                Last updated {formatDateTimeIst(settings.ai_consent_updated_at)}
              </p>
            )}
          </div>
        </section>

        <section className="grid gap-4 p-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-[#0F2329]">Data storage</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">
              Where prototype records and uploaded files are stored.
            </p>
          </div>
          <div className="space-y-2 text-xs leading-relaxed text-[#4B5D60] md:col-span-8">
            {publicConfig?.storage_note && publicConfig.storage_note.includes('Turso') ? (
              <>
                <p className="font-medium text-[#0F2329]">{publicConfig.storage_note}</p>
                <p>
                  Uploaded notices, invoices, and generated ReportLab PDFs are stored privately (not directly public) and served only through backend download routes.
                </p>
              </>
            ) : (
              <>
                <p>
                  SQLite ledger:{' '}
                  <code className="rounded-lg bg-[#F3F5F5] px-2 py-0.5 font-mono text-[11px] text-[#0F2329]">
                    backend/data/praman.db
                  </code>
                </p>
                <p>
                  Uploaded documents:{' '}
                  <code className="rounded-lg bg-[#F3F5F5] px-2 py-0.5 font-mono text-[11px] text-[#0F2329]">
                    backend/data/uploads/
                  </code>{' '}
                  (outside public static folders)
                </p>
                <p>
                  Generated PDF packs:{' '}
                  <code className="rounded-lg bg-[#F3F5F5] px-2 py-0.5 font-mono text-[11px] text-[#0F2329]">
                    backend/data/reports/
                  </code>
                </p>
              </>
            )}
          </div>
        </section>

        <section className="grid gap-4 p-6 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="text-sm font-semibold text-[#0F2329]">Reset demo data</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#4B5D60]">
              Restore Sample Mobile Store to its initial seeded state.
            </p>
          </div>
          <div className="md:col-span-8">
            <p className="text-xs leading-relaxed text-[#4B5D60]">
              Deletes uploaded demo files and generated PDFs, resets AI consent to local-only, and restores the original 60 fictional transactions.
            </p>
            <button
              type="button"
              disabled={resetMutation.isPending}
              onClick={() => {
                if (
                  window.confirm(
                    'Reset all demo data, uploaded files, cases, and generated reports back to the initial state?'
                  )
                ) {
                  resetMutation.mutate();
                }
              }}
              className="slate-pill-secondary mt-3 border-[#FECDD3] px-4 py-2 text-xs text-[#B91C1C] hover:bg-[#FFF1F2]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {resetMutation.isPending ? 'Resetting...' : 'Reset demo data'}
            </button>
          </div>
        </section>
      </div>

      {/* Honest Transparency Comparison */}
      <section>
        <h2 className="px-1 text-lg font-semibold text-[#0F2329]">
          What is real and what is simulated
        </h2>
        <div className="slate-card mt-3 grid divide-y divide-[#E1E6E6] overflow-hidden md:grid-cols-2 md:divide-x md:divide-y-0">
          <div className="p-6">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-[#16A36A]">
              <CheckCircle2 className="h-4 w-4" />
              Working in this prototype
            </h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#4B5D60]">
              <li>SQLite persistence with WAL mode, foreign keys, and integer paise storage.</li>
              <li>Rolling 60-day 95th percentile documentation suggestions.</li>
              <li>Quick notes with server timestamps and late-note detection (&gt;24h).</li>
              <li>Signature-validated uploads (PDF/PNG/JPEG), 5 MB cap, UUID storage.</li>
              <li>Deterministic matching, mismatches, and 6-item evidence checklist.</li>
              <li>Source-backed Route A and Route B timeline calculations.</li>
              <li>Server-side ReportLab Evidence Pack PDF with SHA-256 hashes.</li>
            </ul>
          </div>
          <div className="bg-[#F8FAFA] p-6">
            <h3 className="text-sm font-semibold text-[#9A6700]">Simulated or optional</h3>
            <ul className="mt-3 space-y-2 text-xs leading-relaxed text-[#4B5D60]">
              <li>Sample payment feed (60 fictional UPI records).</li>
              <li>Simulate incoming payment button (creates a local demo event).</li>
              <li>Bundled fictional PDF hold notices and retail invoice.</li>
              <li>SHA-256 matched pre-recorded sample analysis (not processed by AI).</li>
              <li>External AI extraction when no backend API key is configured.</li>
              <li>No bank, payment app, NPCI, police, or NCRP API integration exists.</li>
            </ul>
          </div>
        </div>
      </section>

      {/* Collapsible Audit Log */}
      <details className="slate-card overflow-hidden">
        <summary className="cursor-pointer px-6 py-4 text-sm font-semibold text-[#0F2329]">
          Recent audit log ({auditData?.items.length ?? 0})
        </summary>
        <div className="overflow-x-auto border-t border-[#E1E6E6] px-6 pb-4 pt-2">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#E1E6E6] text-[#4B5D60]">
              <tr>
                <th className="py-2 pr-4 font-semibold">Timestamp (IST)</th>
                <th className="py-2 pr-4 font-semibold">Entity</th>
                <th className="py-2 pr-4 font-semibold">Action</th>
                <th className="py-2 font-semibold">Record ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E1E6E6]">
              {(auditData?.items ?? []).map((entry) => (
                <tr key={entry.id}>
                  <td className="whitespace-nowrap py-2.5 pr-4 text-[#64748B]">
                    {formatDateTimeIst(entry.created_at)}
                  </td>
                  <td className="py-2.5 pr-4 text-[#4B5D60]">{entry.entity_type}</td>
                  <td className="py-2.5 pr-4 font-semibold text-[#0F2329]">
                    {actionLabel(entry.action)}
                  </td>
                  <td className="py-2.5 font-mono text-[11px] text-[#64748B]">
                    {entry.entity_id}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
