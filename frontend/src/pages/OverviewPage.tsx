import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import {
  actionLabel,
  caseStatusLabel,
  formatAttentionDetail,
  formatDateTimeIst,
  formatInrFromPaise,
  routeShortLabel,
} from '../lib/format';
import { ErrorState, LoadingState } from '../components/StatusStates';
import {
  AnimatedCounter,
  StaggerGroup,
  StaggerItem,
  TiltSurface,
} from '../components/MotionPrimitives';

export function OverviewPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['overview'],
    queryFn: api.getOverview,
  });

  if (isLoading) return <LoadingState label="Loading workspace overview..." />;
  if (isError || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to reach local backend API.'}
        onRetry={() => refetch()}
      />
    );
  }

  const { metrics, recent_payments, recent_cases, attention_preview, recent_activity } = data;

  return (
    <div className="space-y-10">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F2329] sm:text-[34px]">
            Overview
          </h1>
          <p className="mt-1.5 text-sm text-[#4B5D60]">
            Snapshot of {data.merchant.business_name} across seeded demo payments, notices, and evidence packs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Link to="/attention" className="slate-pill-secondary px-4 py-2.5 text-xs">
            Needs attention ({metrics.attention_count})
          </Link>
          <Link to="/payments" className="slate-pill-primary px-5 py-2.5 text-xs">
            View payments
          </Link>
        </div>
      </div>

      {/* Elevated Metric Strip with animated count-up figures */}
      <StaggerGroup className="slate-card grid grid-cols-2 gap-y-2 p-2 sm:p-3 lg:grid-cols-4 lg:gap-x-3">
        <StaggerItem className="rounded-2xl p-4 transition hover:bg-[#F3F5F5]/70 sm:p-5">
          <div className="text-xs font-medium text-[#5A6D72]">Recorded payments</div>
          <div className="mt-2 text-3xl font-semibold tracking-tight text-[#0F2329]">
            <AnimatedCounter value={metrics.total_payments} />
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl bg-[#FEF9E3]/70 p-4 transition hover:bg-[#FEF9E3] sm:p-5">
          <div className="text-xs font-medium text-[#7A5908]">Worth a quick note</div>
          <div className="mt-2 flex flex-wrap items-baseline gap-2">
            <span className="text-3xl font-semibold tracking-tight text-[#0F2329]">
              <AnimatedCounter value={metrics.flagged_payments} />
            </span>
            <span className="rounded-full bg-white/85 px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
              {metrics.flagged_needing_note} without note
            </span>
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl bg-[#EEF4FF]/70 p-4 transition hover:bg-[#EEF4FF] sm:p-5">
          <div className="text-xs font-medium text-[#1769FF]">Open cases</div>
          <div className="mt-2 text-3xl font-semibold tracking-tight text-[#0F2329]">
            <AnimatedCounter value={metrics.open_cases} />
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl bg-[#ECFDF5]/70 p-4 transition hover:bg-[#ECFDF5] sm:p-5">
          <div className="text-xs font-medium text-[#157850]">Evidence packs prepared</div>
          <div className="mt-2 text-3xl font-semibold tracking-tight text-[#0F2329]">
            <AnimatedCounter value={metrics.prepared_reports} />
          </div>
        </StaggerItem>
      </StaggerGroup>

      {/* Primary Two-Column Focus: Priority Actions & Recent Payments */}
      <div className="grid gap-8 lg:grid-cols-12">
        {/* Recent Payments */}
        <section className="lg:col-span-7">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-lg font-semibold text-[#0F2329]">Recent payments</h2>
            <Link to="/payments" className="text-xs font-semibold text-[#1769FF] hover:text-[#0F56D9]">
              View all →
            </Link>
          </div>
          <div className="slate-card mt-3 overflow-hidden">
            <ul className="divide-y divide-[#E1E6E6]">
              {recent_payments.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/payments/${p.id}`}
                    className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-[#F3F5F5]/65"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[13px] font-semibold text-[#0F2329]">
                          {p.upi_ref}
                        </span>
                        {p.flagged && (
                          <span className="rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
                            Worth a quick note
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-xs text-[#64748B]">
                        {formatDateTimeIst(p.paid_at)}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold tabular-nums text-[#0F2329]">
                        {formatInrFromPaise(p.amount_paise)}
                      </div>
                      <div className="text-[11px] text-[#4B5D60]">
                        {p.note_count ? `${p.note_count} note` : 'No note'}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Priority Queue */}
        <section className="lg:col-span-5">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-lg font-semibold text-[#0F2329]">Needs attention</h2>
            <Link to="/attention" className="text-xs font-semibold text-[#1769FF] hover:text-[#0F56D9]">
              See queue →
            </Link>
          </div>
          <div className="slate-card mt-3 divide-y divide-[#E1E6E6] overflow-hidden">
            {attention_preview.length === 0 ? (
              <p className="px-5 py-10 text-sm text-[#4B5D60]">Nothing pending right now.</p>
            ) : (
              attention_preview.slice(0, 5).map((item) => (
                <div key={item.id} className="flex items-start justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-[#0F2329]">{item.title}</p>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#4B5D60]">
                      {formatAttentionDetail(item.detail)}
                    </p>
                  </div>
                  <Link
                    to={item.target_url}
                    className="slate-pill-secondary shrink-0 px-3.5 py-1.5 text-xs text-[#1769FF]"
                  >
                    {item.action_label}
                  </Link>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {/* Secondary Row: Open Cases & Recent Activity */}
      <div className="grid gap-8 lg:grid-cols-12">
        <section className="lg:col-span-6">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-lg font-semibold text-[#0F2329]">Open cases</h2>
            <Link to="/cases" className="text-xs font-semibold text-[#1769FF] hover:text-[#0F56D9]">
              All cases →
            </Link>
          </div>
          <div className="slate-card mt-3 divide-y divide-[#E1E6E6] overflow-hidden">
            {recent_cases.length === 0 ? (
              <p className="px-5 py-10 text-sm text-[#4B5D60]">
                No documentation cases yet. Select “I received a notice” to start one.
              </p>
            ) : (
              recent_cases.map((c) => (
                <TiltSurface key={c.id} maxTilt={2.2} sheen={false}>
                  <Link
                    to={`/cases/${c.id}`}
                    className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-[#F3F5F5]/75"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-mono text-[13px] font-semibold text-[#0F2329]">
                          {c.id}
                        </span>
                        <span className="rounded-full bg-[#EFF5FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#1769FF]">
                          {caseStatusLabel(c.status)}
                        </span>
                      </div>
                      <p className="mt-1 truncate text-xs text-[#4B5D60]">
                        {routeShortLabel(c.route)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold tabular-nums text-[#0F2329]">
                        {formatInrFromPaise(c.disputed_amount_paise)}
                      </div>
                      <div className="text-[11px] text-[#5A6D72]">
                        {formatDateTimeIst(c.updated_at)}
                      </div>
                    </div>
                  </Link>
                </TiltSurface>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-6">
          <div className="px-1">
            <h2 className="text-lg font-semibold text-[#0F2329]">Recent activity</h2>
          </div>
          <ul className="slate-card mt-3 divide-y divide-[#E1E6E6] overflow-hidden">
            {recent_activity.slice(0, 6).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-3.5 text-xs">
                <div className="min-w-0 truncate">
                  <span className="font-semibold text-[#0F2329]">{actionLabel(a.action)}</span>
                  <span className="ml-2 font-mono text-[11px] text-[#64748B]">{a.entity_id}</span>
                </div>
                <span className="shrink-0 text-[11px] text-[#64748B]">
                  {formatDateTimeIst(a.created_at)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
