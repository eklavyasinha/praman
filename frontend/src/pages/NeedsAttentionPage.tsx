import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { formatAttentionDetail } from '../lib/format';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates';
import { AnimatedCounter, StaggerGroup, StaggerItem } from '../components/MotionPrimitives';

export function NeedsAttentionPage() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['needs-attention'],
    queryFn: api.getNeedsAttention,
  });

  if (isLoading) return <LoadingState label="Checking pending items..." />;
  if (isError || !data) {
    return (
      <ErrorState
        message={error instanceof Error ? error.message : 'Unable to load Needs Attention.'}
        onRetry={() => refetch()}
      />
    );
  }

  const groups = [
    {
      key: 'HIGH',
      title: 'Needs review now',
      items: data.items.filter((i) => i.priority === 'HIGH'),
    },
    {
      key: 'MEDIUM',
      title: 'Missing documentation and upcoming dates',
      items: data.items.filter((i) => i.priority === 'MEDIUM'),
    },
    {
      key: 'NORMAL',
      title: 'Payments worth a quick note',
      items: data.items.filter((i) => i.priority === 'NORMAL'),
    },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F2329] sm:text-[34px]">
          Needs Attention
        </h1>
        <p className="mt-1.5 text-sm text-[#4B5D60]">
          Everything needing a merchant decision, missing bill, or quick note — ranked in one calm queue.
        </p>
      </div>

      {/* Elevated summary strip with animated counters */}
      <StaggerGroup className="slate-card grid grid-cols-3 gap-2 p-2 sm:gap-3 sm:p-3">
        <StaggerItem className="rounded-2xl bg-[#FFF1F2]/75 p-4 transition hover:bg-[#FFF1F2] sm:p-5">
          <div className="text-xs font-medium text-[#9F1239]">High priority</div>
          <div className="mt-2 text-2xl font-semibold text-[#B91C1C]">
            <AnimatedCounter value={data.counts.high} />
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl bg-[#FEF9E3]/75 p-4 transition hover:bg-[#FEF9E3] sm:p-5">
          <div className="text-xs font-medium text-[#7A5908]">Missing items</div>
          <div className="mt-2 text-2xl font-semibold text-[#9A6700]">
            <AnimatedCounter value={data.counts.medium} />
          </div>
        </StaggerItem>
        <StaggerItem className="rounded-2xl bg-[#F3F5F5] p-4 transition hover:bg-[#E7EBEB]/80 sm:p-5">
          <div className="text-xs font-medium text-[#4B5D60]">Quick notes</div>
          <div className="mt-2 text-2xl font-semibold text-[#0F2329]">
            <AnimatedCounter value={data.counts.normal} />
          </div>
        </StaggerItem>
      </StaggerGroup>

      {data.items.length === 0 ? (
        <EmptyState
          title="All records look organised"
          message="No unconfirmed notices, missing documents, or un-noted flagged payments remain."
          action={
            <Link to="/payments" className="slate-pill-primary text-xs">
              Browse payments
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          {groups.map((group) => (
            <section key={group.key}>
              <div className="flex items-center gap-2.5 px-1">
                <h2 className="text-base font-semibold text-[#0F2329]">
                  {group.title}
                </h2>
                <span className="rounded-full bg-[#E7EBEB] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#0F2329]">
                  {group.items.length}
                </span>
              </div>
              <ul className="slate-card mt-3 divide-y divide-[#E1E6E6] overflow-hidden">
                {group.items.map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 transition hover:bg-[#F3F5F5]/55 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#0F2329]">{item.title}</p>
                      <p className="mt-0.5 text-xs text-[#4B5D60]">
                        {formatAttentionDetail(item.detail)}
                      </p>
                    </div>
                    <Link
                      to={item.target_url}
                      className="slate-pill-secondary shrink-0 px-4 py-2 text-xs text-[#1769FF]"
                    >
                      {item.action_label}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
