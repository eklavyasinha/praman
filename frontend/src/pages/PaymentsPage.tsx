import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, FileText, Plus, Search, StickyNote } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateTimeIst, formatInrFromPaise } from '../lib/format';
import type { PaymentRecord } from '../types/api';
import { EmptyState, ErrorState, LoadingState } from '../components/StatusStates';
import { QuickNoteModal } from '../components/QuickNoteModal';

const FILTER_OPTIONS: Array<{ value: 'all' | 'flagged' | 'unflagged'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'flagged', label: 'Worth a quick note' },
  { value: 'unflagged', label: 'Standard' },
];

export function PaymentsPage() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [flaggedFilter, setFlaggedFilter] = useState<'all' | 'flagged' | 'unflagged'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [noteTarget, setNoteTarget] = useState<PaymentRecord | null>(null);
  const [simNotice, setSimNotice] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 260);
    return () => clearTimeout(t);
  }, [searchInput]);

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ['payments', debouncedSearch, flaggedFilter, dateFrom, dateTo, page],
    queryFn: () =>
      api.getPayments({
        search: debouncedSearch,
        flagged: flaggedFilter,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        page,
        page_size: 20,
      }),
    placeholderData: (prev) => prev,
  });

  const simulateMutation = useMutation({
    mutationFn: () => api.simulatePayment(),
    onSuccess: (created) => {
      setSimNotice(
        `Simulated demo event added (${created.upi_ref}, ${formatInrFromPaise(created.amount_paise)}) — not a real UPI payment.`
      );
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ['payments'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['needs-attention'] });
    },
    onError: (err: Error) => setSimNotice(`Simulation failed: ${err.message}`),
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[#0F2329] sm:text-[34px]">
            Payments
          </h1>
          <p className="mt-1.5 text-sm text-[#4B5D60]">
            Fictional UPI ledger for Sample Mobile Store. Suggestions highlight records worth documenting and never block payments.
          </p>
        </div>
        <button
          type="button"
          disabled={simulateMutation.isPending}
          onClick={() => simulateMutation.mutate()}
          className="slate-pill-secondary shrink-0 px-4 py-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5 text-[#1769FF]" />
          {simulateMutation.isPending ? 'Adding...' : 'Simulate incoming payment'}
        </button>
      </div>

      {simNotice && (
        <div
          className="flex items-center justify-between gap-3 rounded-2xl border border-[#BFDBFE] bg-[#EFF5FF] px-4 py-3 text-xs text-[#0F2329]"
          role="status"
        >
          <span>{simNotice}</span>
          <button
            type="button"
            onClick={() => setSimNotice(null)}
            className="font-semibold text-[#1769FF] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3.5 top-2.5 h-4 w-4 text-[#64748B]" />
            <label htmlFor="payments-search" className="sr-only">
              Search by UPI reference or amount
            </label>
            <input
              id="payments-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search UPI ref or amount"
              className="input-field rounded-full py-2 !pl-10 text-xs"
            />
          </div>

          {/* Segmented Pill Filter */}
          <div
            className="inline-flex w-fit rounded-full border border-[#E1E6E6] bg-white p-1"
            role="group"
            aria-label="Filter payments"
          >
            {FILTER_OPTIONS.map((opt) => {
              const active = flaggedFilter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setFlaggedFilter(opt.value);
                    setPage(1);
                  }}
                  aria-pressed={active}
                  className={`relative shrink-0 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active ? 'text-white' : 'text-[#4B5D60] hover:text-[#0F2329]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="payments-filter-pill"
                      transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                      className="absolute inset-0 rounded-full bg-[#0F2329]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Filter from date"
            className="input-field w-auto rounded-full py-1.5 text-xs"
          />
          <span className="text-xs text-[#64748B]">to</span>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            aria-label="Filter to date"
            className="input-field w-auto rounded-full py-1.5 text-xs"
          />
        </div>
      </div>

      {isLoading ? (
        <LoadingState label="Loading payments..." />
      ) : isError || !data ? (
        <ErrorState
          message={error instanceof Error ? error.message : 'Could not fetch payments.'}
          onRetry={() => refetch()}
        />
      ) : data.items.length === 0 ? (
        <EmptyState
          title="No matching payments"
          message="Clear your search text, switch back to All payments, or widen the date range."
          action={
            <button
              type="button"
              onClick={() => {
                setSearchInput('');
                setDebouncedSearch('');
                setFlaggedFilter('all');
                setDateFrom('');
                setDateTo('');
                setPage(1);
              }}
              className="slate-pill-secondary text-xs"
            >
              Reset filters
            </button>
          }
        />
      ) : (
        <>
          {/* Desktop Ledger Table */}
          <div className="slate-card hidden overflow-x-auto lg:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[#E1E6E6] bg-[#F8FAFA] text-[11px] font-semibold uppercase tracking-wider text-[#4B5D60]">
                <tr>
                  <th className="px-5 py-3.5">Date (IST)</th>
                  <th className="px-5 py-3.5">Reference</th>
                  <th className="px-5 py-3.5 text-right">Amount</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Records</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E1E6E6]">
                {data.items.map((p) => (
                  <tr key={p.id} className="group transition-colors duration-150 hover:bg-[#F3F5F5]/85">
                    <td className="whitespace-nowrap px-5 py-4 text-xs text-[#4B5D60]">
                      <div>{formatDateTimeIst(p.paid_at)}</div>
                      {p.source === 'simulated_demo_event' && (
                        <div className="mt-0.5 text-[11px] font-semibold text-[#1769FF]">
                          Simulated event
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-4">
                      <Link
                        to={`/payments/${p.id}`}
                        className="font-mono text-[13px] font-semibold text-[#0F2329] hover:text-[#1769FF]"
                      >
                        {p.upi_ref}
                      </Link>
                      <div className="mt-0.5 text-[11px] text-[#64748B]">{p.payer_hint_masked}</div>
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right text-sm font-semibold tabular-nums text-[#0F2329]">
                      {formatInrFromPaise(p.amount_paise)}
                    </td>
                    <td className="px-5 py-4">
                      {p.flagged ? (
                        <div>
                          <span className="inline-block rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
                            Worth a quick note
                          </span>
                          <div className="mt-1 text-[11px] text-[#64748B]">
                            {p.flag_reasons.map((r) => r.code.replace(/_/g, ' ').toLowerCase()).join(', ')}
                          </div>
                        </div>
                      ) : (
                        <span className="text-xs text-[#64748B]">Standard</span>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs text-[#4B5D60]">
                      <div className="flex items-center gap-3 tabular-nums">
                        <span className="inline-flex items-center gap-1" title="Merchant notes">
                          <StickyNote className="h-3.5 w-3.5 text-[#64748B]" />
                          {p.note_count ?? 0}
                        </span>
                        <span className="inline-flex items-center gap-1" title="Attached documents">
                          <FileText className="h-3.5 w-3.5 text-[#64748B]" />
                          {p.doc_count ?? 0}
                        </span>
                      </div>
                      {p.latest_note && (
                        <div className="mt-1 max-w-[180px] truncate text-[11px] text-[#4B5D60]">
                          {p.latest_note.chips.join(', ')}
                          {p.latest_note.text ? ` — ${p.latest_note.text}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-5 py-4 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setNoteTarget(p)}
                          className="rounded-full border border-[#E1E6E6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F2329] transition hover:border-[#0F2329] hover:bg-[#0F2329] hover:text-white"
                        >
                          Quick note
                        </button>
                        <Link
                          to={`/payments/${p.id}`}
                          className="px-2 py-1.5 text-xs font-semibold text-[#1769FF] hover:text-[#0F56D9]"
                        >
                          Open
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Card List */}
          <ul className="slate-card divide-y divide-[#E1E6E6] overflow-hidden lg:hidden">
            {data.items.map((p) => (
              <li key={p.id} className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      to={`/payments/${p.id}`}
                      className="block truncate font-mono text-[13px] font-semibold text-[#0F2329]"
                    >
                      {p.upi_ref}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">
                      {formatDateTimeIst(p.paid_at)}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold tabular-nums text-[#0F2329]">
                    {formatInrFromPaise(p.amount_paise)}
                  </span>
                </div>

                {p.flagged && (
                  <div className="mt-2.5">
                    <span className="inline-block rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
                      Worth a quick note
                    </span>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between pt-1">
                  <span className="text-[11px] text-[#4B5D60]">
                    {p.note_count ?? 0} notes, {p.doc_count ?? 0} files
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setNoteTarget(p)}
                      className="rounded-full border border-[#E1E6E6] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#0F2329]"
                    >
                      Quick note
                    </button>
                    <Link to={`/payments/${p.id}`} className="text-xs font-semibold text-[#1769FF]">
                      Open
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {/* Pagination */}
          <div className="flex flex-col items-center justify-between gap-3 pt-2 text-xs text-[#4B5D60] sm:flex-row">
            <span className="tabular-nums">
              Page {data.page} of {data.total_pages} ({data.total} payments)
              {isFetching ? ' Updating...' : ''}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="slate-pill-secondary px-4 py-2 text-xs"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="slate-pill-secondary px-4 py-2 text-xs"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </>
      )}

      <QuickNoteModal payment={noteTarget} onClose={() => setNoteTarget(null)} />
    </div>
  );
}
