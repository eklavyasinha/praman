import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  FilePlus2,
  FolderOpen,
  LayoutDashboard,
  ReceiptIndianRupee,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../lib/api';
import { BrandMark } from './BrandMark';
import { NoticeIntakeModal } from './NoticeIntakeModal';
import { PageTransition } from './MotionPrimitives';

const NAV_ITEMS = [
  { to: '/overview', label: 'Overview', icon: LayoutDashboard },
  { to: '/payments', label: 'Payments', icon: ReceiptIndianRupee },
  { to: '/cases', label: 'Cases', icon: FolderOpen },
  { to: '/attention', label: 'Needs Attention', icon: AlertTriangle },
  { to: '/privacy', label: 'Privacy & Data', icon: ShieldCheck },
];

export function AppShell() {
  const [intakeOpen, setIntakeOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const { data: config } = useQuery({
    queryKey: ['public-config'],
    queryFn: api.getConfig,
    staleTime: 5 * 60 * 1000,
  });

  const { data: attention } = useQuery({
    queryKey: ['needs-attention'],
    queryFn: api.getNeedsAttention,
    staleTime: 15 * 1000,
  });

  const merchantName = config?.merchant?.business_name ?? 'Sample Mobile Store';
  const attentionTotal = attention?.counts.total ?? 0;

  return (
    <div className="min-h-svh bg-[#F3F5F5] text-[#0F2329]">
      <a
        href="#workspace-main"
        className="skip-link slate-pill-primary px-4 py-2 text-xs"
      >
        Skip to content
      </a>
      <div className="flex min-h-svh">
        {/* Desktop Sidebar */}
        <aside className="sticky top-0 hidden h-svh w-64 shrink-0 flex-col overflow-y-auto border-r border-[#E1E6E6] bg-white md:flex">
          <div className="flex items-center gap-2.5 px-5 py-5">
            <Link to="/" className="flex items-center gap-2.5 focus:outline-none">
              <BrandMark size={28} tone="light" />
              <div className="leading-tight">
                <div className="text-[15px] font-bold tracking-[0.06em] text-[#0F2329]">
                  PRAMAN
                </div>
                <div className="text-[11px] font-medium text-[#5A6D72]">Portfolio prototype</div>
              </div>
            </Link>
          </div>

          <div className="px-4 pt-1">
            <button
              type="button"
              onClick={() => setIntakeOpen(true)}
              className="slate-pill-primary w-full py-2.5 text-[13px]"
            >
              <FilePlus2 className="h-4 w-4" />
              I received a notice
            </button>
          </div>

          <nav className="mt-5 flex-1 space-y-1 px-3" aria-label="Main navigation">
            {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative flex items-center justify-between rounded-full px-3.5 py-2.5 text-[13px] font-medium transition ${
                    isActive
                      ? 'text-white'
                      : 'text-[#4B5D60] hover:bg-[#F3F5F5] hover:text-[#0F2329]'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="sidebar-active-pill"
                        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                        className="absolute inset-0 rounded-full bg-[#0F2329]"
                      />
                    )}
                    <span className="relative z-10 flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${isActive ? 'text-[#BCEBF2]' : 'text-[#64748B]'}`}
                      />
                      {label}
                    </span>
                    {to === '/attention' && attentionTotal > 0 && (
                      <span
                        className={`relative z-10 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          isActive
                            ? 'bg-[#1769FF] text-white'
                            : 'bg-[#E7EBEB] text-[#0F2329]'
                        }`}
                      >
                        {attentionTotal}
                      </span>
                    )}
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          {/* Calm Merchant & Prototype Footer */}
          <div className="border-t border-[#E1E6E6] p-4">
            <div className="rounded-2xl bg-[#F3F5F5] p-3.5">
              <div className="text-xs font-semibold text-[#0F2329]">{merchantName}</div>
              <div className="mt-0.5 text-[11px] text-[#4B5D60]">
                {config?.merchant?.business_category ?? 'Mobile & Electronics Retail'}
              </div>
              <div className="mt-2.5 inline-block rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-2.5 py-0.5 text-[11px] font-semibold text-[#7A5908]">
                Demo mode — sample data
              </div>
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-[#5A6D72]">
              Independent concept prototype created as a portfolio project.
              Demo data only — not affiliated with any bank, payment app, or government authority.
            </p>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#E1E6E6] bg-white/90 px-4 py-3 backdrop-blur-md md:px-8">
            <div className="flex min-w-0 items-center gap-2 md:hidden">
              <Link to="/" className="flex items-center gap-2">
                <BrandMark size={24} tone="light" />
                <span className="truncate text-sm font-bold tracking-[0.06em] text-[#0F2329]">PRAMAN</span>
              </Link>
            </div>

            <div className="hidden min-w-0 items-center gap-3 md:flex">
              <span className="whitespace-nowrap rounded-full border border-[#E5C13B] bg-[#FEF9E3] px-3 py-1 text-[11px] font-semibold text-[#7A5908]">
                Demo mode — sample data
              </span>
              <span className="truncate whitespace-nowrap text-xs text-[#4B5D60]">
                Merchant: <strong className="font-semibold text-[#0F2329]">{merchantName}</strong>
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Link
                to="/"
                className="slate-pill-ghost hidden whitespace-nowrap px-3.5 py-1.5 text-xs font-medium sm:inline-flex"
              >
                Overview page
              </Link>
              <button
                type="button"
                onClick={() => setIntakeOpen(true)}
                className="slate-pill-primary px-3.5 py-2 text-xs md:hidden"
              >
                <FilePlus2 className="h-3.5 w-3.5" />
                Add notice
              </button>
            </div>
          </header>

          {/* Main Content Area */}
          <main
            id="workspace-main"
            className="mx-auto w-full max-w-6xl flex-1 scroll-pb-28 px-4 pb-28 pt-6 md:px-8 md:pb-14 md:pt-8"
          >
            <AnimatePresence mode="wait" initial={false}>
              <PageTransition key={location.pathname}>
                <Outlet />
              </PageTransition>
            </AnimatePresence>
            <footer className="mt-14 pt-6 text-xs leading-relaxed text-[#5A6D72]">
              <p>
                Independent concept prototype created as a portfolio project.
                Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.
                Praman provides general documentation assistance, not legal advice. Confirm applicable processes with your bank or a qualified professional.
              </p>
            </footer>
          </main>
        </div>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-[#E1E6E6] bg-white/95 px-2 py-2 shadow-[0_-4px_16px_rgba(15,35,41,0.06)] backdrop-blur-md md:hidden"
        aria-label="Mobile navigation"
      >
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex min-w-0 flex-1 flex-col items-center gap-0.5 rounded-full px-1 py-1.5 text-[11px] font-semibold transition ${
                isActive ? 'bg-[#0F2329] text-white' : 'text-[#4B5D60]'
              }`
            }
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {label.replace('Needs Attention', 'Attention').replace('Privacy & Data', 'Privacy')}
            </span>
            {to === '/attention' && attentionTotal > 0 && (
              <span className="absolute right-1.5 top-0.5 rounded-full bg-[#1769FF] px-1.5 text-[11px] font-bold leading-tight text-white">
                {attentionTotal}
              </span>
            )}
          </NavLink>
        ))}
      </nav>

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
