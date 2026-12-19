import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { FilePlus2 } from 'lucide-react';
import { api } from '../lib/api';
import {
  caseStatusLabel,
  formatDateTimeIst,
  formatInrFromPaise,
  routeShortLabel,
} from '../lib/format';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates';
import { NoticeIntakeModal } from '../components/NoticeIntakeModal';
import { ProgressBar, TiltSurface } from '../components/MotionPrimitives';

export function CasesPage() {
  const [intakeOpen, setIntakeOpen] = useState(false);
  const navigate = useNavigate();

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['cases'],
    queryFn: api.getCases,
  });

  if (isLoading) return <LoadingState label="Loading cases..." />;
  if (isError || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load cases.'}
        onRetry={() => refetch()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F2329] sm:text-[34px]">
            Cases
          </h1>
          <p className="mt-1.5 text-sm text-[#4B5D60]">
            Hold-notice documentation packs, matched UPI records, and source-backed timelines ready for review.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setIntakeOpen(true)}
          className="slate-pill-primary shrink-0 px-5 py-2.5 text-xs"
        >
          <FilePlus2 className="h-4 w-4" />
          I received a notice
        </button>
      </div>

      {data.items.length === 0 ? (
        <EmptyState
          title="No documentation cases yet"
          message="Open a bundled fictional sample notice or upload a PDF, PNG, or JPEG notice to begin."
          action={
            <button
              type="button"
              onClick={() => setIntakeOpen(true)}
              className="slate-pill-primary text-xs"
            >
              I received a notice
            </button>
          }
        />
      ) : (
        <div className="slate-card overflow-hidden">
          <ul className="divide-y divide-[#E1E6E6]">
            {data.items.map((c) => {
              const match = c.checklist_summary?.match(/(\d+)\s+of\s+(\d+)/i);
              const doneItems = match ? Number(match[1]) : 0;
              const totalItems = match ? Number(match[2]) : 6;
              return (
              <li key={c.id}>
                <TiltSurface maxTilt={1.6} sheen={false}>
                  <Link
                    to={`/cases/${c.id}`}
                    className="grid gap-3 px-5 py-4 transition hover:bg-[#F3F5F5]/75 md:grid-cols-12 md:items-center"
                  >
                    <div className="md:col-span-5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-sm font-semibold text-[#0F2329]">{c.id}</span>
                        <span className="rounded-full bg-[#EFF5FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1769FF]">
                          {caseStatusLabel(c.status)}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-medium text-[#0F2329]">
                        {c.holding_entity ?? 'Holding entity pending review'}
                      </p>
                      <p className="text-[11px] text-[#4B5D60]">{routeShortLabel(c.route)}</p>
                    </div>

                    <div className="md:col-span-2 md:text-right">
                      <div className="text-sm font-semibold tabular-nums text-[#0F2329]">
                        {formatInrFromPaise(c.disputed_amount_paise)}
                      </div>
                      <div className="text-[11px] text-[#5A6D72]">Disputed</div>
                    </div>

                    <div className="md:col-span-2">
                      <div className="font-mono text-xs text-[#0F2329]">
                        {c.payment_upi_ref ?? 'Unmatched'}
                      </div>
                      <div className="text-[11px] text-[#5A6D72]">
                        {c.payment_upi_ref ? 'Linked UPI ref' : 'Awaiting match'}
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5 md:col-span-3 md:items-end">
                      <span className="text-xs font-semibold text-[#0F2329]">
                        {c.checklist_summary ?? 'Checklist ready'}
                      </span>
                      <ProgressBar
                        current={doneItems}
                        total={totalItems}
                        tone="emerald"
                        className="max-w-[160px]"
                      />
                      <span className="text-[11px] text-[#5A6D72]">
                        {formatDateTimeIst(c.updated_at)}
                      </span>
                    </div>
                  </Link>
                </TiltSurface>
              </li>
              );
            })}
          </ul>
        </div>
      )}

      <NoticeIntakeModal
        open={intakeOpen}
        onClose={() => setIntakeOpen(false)}
        onCreated={(caseId) => {
          setIntakeOpen(false);
          navigate(`/cases/${caseId}`);
        }}
      />
    </div>
  );
}
