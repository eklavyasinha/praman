import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileSearch,
  FileText,
  FolderLock,
  Lock,
  Menu,
  MousePointer2,
  ReceiptIndianRupee,
  Scale,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { AnimatedCounter, EASE_OUT_EXPO, ProgressBar, TiltSurface } from '../components/MotionPrimitives';

gsap.registerPlugin(ScrollTrigger);

const HeroComposition = lazy(() => import('../components/HeroComposition'));

type MegaKey = 'workflow' | 'routes' | 'transparency' | null;
type ChapterKey = 'record' | 'match' | 'prepare';
type RouteChoice = 'ROUTE_A' | 'ROUTE_B' | 'ROUTE_C';

const MARQUEE_ITEMS = [
  { title: 'Sample Mobile Store', sub: '60 Demo UPI Payments', icon: ReceiptIndianRupee },
  { title: 'Rolling 60d P95', sub: 'Deterministic Note Rule', icon: SlidersHorizontal },
  { title: 'Signature Guard', sub: 'PDF / PNG / JPEG ≤ 5 MB', icon: Lock },
  { title: 'SHA-256 Match', sub: 'Pre-recorded Sample Mode', icon: FileSearch },
  { title: 'MHA NCRP SOP', sub: 'Route A Reference', icon: Scale },
  { title: 'RBI Nov 2026', sub: 'Route B Reference', icon: CalendarClock },
  { title: 'ReportLab Pack', sub: 'Verified PDF Export', icon: FileCheck2 },
];

const ROUTE_SUMMARIES: Record<
  RouteChoice,
  { label: string; title: string; effective: string; body: string; chips: string[]; tone: string }
> = {
  ROUTE_A: {
    label: 'Route A',
    title: 'Police / investigating-authority-linked hold',
    effective: 'MHA / I4C NCRP-CFCFRMS SOP (02 January 2026)',
    body: 'Covers 7-day bank submission after representation and 15-day IO review. Displays version caution and conditional 90-day review without an automatic unfreeze countdown.',
    chips: ['7d bank submission', '15d IO review', 'Conditional 90d note'],
    tone: 'bg-[#1769FF] text-white',
  },
  ROUTE_B: {
    label: 'Route B',
    title: 'Bank-initiated debit hold (RBI 2026 Directions)',
    effective: 'Mandatory effective 1 July 2027 (unless early-adopted)',
    body: 'Tracks 7-day explanation, 7-day bank decision, and separates the 30-day police-reference continuation rule (31st day only if EDD satisfied) from the 30-day Nodal Officer grievance SLA.',
    chips: ['7d explanation', '30d police reference', 'Separate 30d grievance SLA'],
    tone: 'bg-[#0F2329] text-white',
  },
  ROUTE_C: {
    label: 'Route C',
    title: 'Unknown or insufficient information',
    effective: 'Information needs verification',
    body: 'When a notice is ambiguous or missing dates, Praman refuses to guess a route and states clearly that a reliable deadline cannot be calculated until confirmed with the bank.',
    chips: ['No guessed deadlines', 'Bank confirmation prompt'],
    tone: 'bg-[#4B5D60] text-white',
  },
};

export function LandingPage() {
  const rootRef = useRef<HTMLDivElement>(null);
  const lastHoverOpenRef = useRef<number>(0);
  const lastHoverKeyRef = useRef<MegaKey>(null);
  const [openMega, setOpenMega] = useState<MegaKey>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileAccordion, setMobileAccordion] = useState<'workflow' | 'routes' | null>(null);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [activeChapter, setActiveChapter] = useState<ChapterKey>('record');
  const [chapterProgress, setChapterProgress] = useState(0);
  const [onDarkSurface, setOnDarkSurface] = useState(false);
  const [showScrubber, setShowScrubber] = useState(false);
  const [routeChoice, setRouteChoice] = useState<RouteChoice>('ROUTE_A');
  const [timelineDay, setTimelineDay] = useState<0 | 7 | 15 | 30>(15);
  const [selectedChip, setSelectedChip] = useState('Phone');
  const [workbenchChecks, setWorkbenchChecks] = useState<Record<string, boolean>>({
    payment: true,
    bill: true,
    item: true,
    note: true,
    notice: false,
    delivery: false,
  });
  const [detailModal, setDetailModal] = useState<'hub' | 'notice' | 'pack' | null>(null);

  useEffect(() => {
    const scope = rootRef.current;
    if (!scope || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mm = gsap.matchMedia();

    mm.add(
      {
        motionOk: '(prefers-reduced-motion: no-preference)',
        reduceMotion: '(prefers-reduced-motion: reduce)',
      },
      (context) => {
        const reduceMotion = Boolean(context.conditions?.reduceMotion);

        // Track sticky top-right floating nav visibility
        ScrollTrigger.create({
          trigger: '.hero-section',
          start: 'bottom 140px',
          onEnter: () => setScrolledPastHero(true),
          onLeaveBack: () => setScrolledPastHero(false),
        });

        // Track bottom scrubber visibility + continuous needle progress across the 3 chapters
        ScrollTrigger.create({
          trigger: '.chapters-zone',
          start: 'top 65%',
          end: 'bottom 75%',
          onToggle: (self) => setShowScrubber(self.isActive),
          onUpdate: (self) => setChapterProgress(self.progress),
        });

        (['record', 'match', 'prepare'] as ChapterKey[]).forEach((key) => {
          ScrollTrigger.create({
            trigger: `#chapter-${key}`,
            start: 'top 55%',
            end: 'bottom 55%',
            onEnter: () => setActiveChapter(key),
            onEnterBack: () => setActiveChapter(key),
          });
        });

        if (reduceMotion) return;

        // Masked staggered hero headline word reveal
        gsap.from('.hero-word', {
          yPercent: 105,
          opacity: 0,
          duration: 0.65,
          stagger: 0.055,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
        });

        // Subtle GSAP reveal choreography (transforms, never empty fade-all)
        gsap.utils.toArray<HTMLElement>('.slate-reveal').forEach((el) => {
          gsap.from(el, {
            y: 34,
            opacity: 0,
            duration: 0.72,
            ease: 'power3.out',
            clearProps: 'transform',
            scrollTrigger: {
              trigger: el,
              start: 'top 85%',
              once: true,
            },
          });
        });

        // Horizontal timeline bars + live vertical playhead scrubbed on scroll
        gsap.from('.timeline-bar-1', {
          xPercent: -24,
          scrollTrigger: {
            trigger: '.timeline-bars-band',
            start: 'top 90%',
            end: 'bottom 30%',
            scrub: 0.8,
          },
        });
        gsap.from('.timeline-bar-2', {
          xPercent: -36,
          scrollTrigger: {
            trigger: '.timeline-bars-band',
            start: 'top 90%',
            end: 'bottom 30%',
            scrub: 0.8,
          },
        });
        gsap.from('.timeline-bar-3', {
          xPercent: -18,
          scrollTrigger: {
            trigger: '.timeline-bars-band',
            start: 'top 90%',
            end: 'bottom 30%',
            scrub: 0.8,
          },
        });
        gsap.fromTo(
          '.timeline-playhead',
          { xPercent: -180 },
          {
            xPercent: 40,
            scrollTrigger: {
              trigger: '.timeline-bars-band',
              start: 'top 90%',
              end: 'bottom 25%',
              scrub: 0.7,
            },
          }
        );

        // Subtle parallax float on dark-band inline UI chips
        gsap.fromTo(
          '.dark-chip-left',
          { y: 12, rotate: -4 },
          {
            y: -10,
            rotate: 2,
            scrollTrigger: {
              trigger: '.dark-invert-zone',
              start: 'top 85%',
              end: 'bottom 25%',
              scrub: 0.9,
            },
          }
        );
        gsap.fromTo(
          '.dark-chip-right',
          { y: -8, rotate: 4 },
          {
            y: 12,
            rotate: -2,
            scrollTrigger: {
              trigger: '.dark-invert-zone',
              start: 'top 85%',
              end: 'bottom 25%',
              scrub: 0.9,
            },
          }
        );
      },
      scope
    );

    return () => {
      mm.revert();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpenMega(null);
        setMobileMenuOpen(false);
        setDetailModal(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Deterministic dark-band check so sticky top-right controls always invert to emerald over dark surfaces
  useEffect(() => {
    const checkDarkSurface = () => {
      const zones = rootRef.current?.querySelectorAll<HTMLElement>(
        '.dark-invert-zone, .footer-backdrop'
      );
      if (!zones || zones.length === 0) {
        setOnDarkSurface(false);
        return;
      }
      const probeY = 56; // Lower-middle of sticky top-right pill (top-5..68px) for crisp dark-band contrast
      const overDark = Array.from(zones).some((el) => {
        const rect = el.getBoundingClientRect();
        return rect.top <= probeY && rect.bottom >= probeY;
      });
      setOnDarkSurface(overDark);
    };

    checkDarkSurface();
    window.addEventListener('scroll', checkDarkSurface, { passive: true });
    window.addEventListener('resize', checkDarkSurface, { passive: true });
    return () => {
      window.removeEventListener('scroll', checkDarkSurface);
      window.removeEventListener('resize', checkDarkSurface);
    };
  }, []);

  const scrollToSection = (id: string) => {
    setOpenMega(null);
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const checkedCount = Object.values(workbenchChecks).filter(Boolean).length;

  return (
    <div ref={rootRef} className="min-h-svh overflow-x-clip bg-[#F3F5F5] text-[#0F2329]">
      <a href="#landing-main" className="skip-link slate-pill-primary px-4 py-2 text-xs">
        Skip to content
      </a>
      {/* Dimmed backdrop behind open desktop mega-menu or mobile drawer */}
      <AnimatePresence>
        {openMega && (
          <motion.div
            key="mega-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setOpenMega(null)}
            className="fixed inset-0 z-40 hidden bg-[#0F2329]/25 backdrop-blur-[2px] lg:block"
          />
        )}
        {mobileMenuOpen && (
          <motion.div
            key="mobile-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 z-40 bg-[#0F2329]/30 backdrop-blur-[2px] lg:hidden"
          />
        )}
      </AnimatePresence>

      {/* TOP NAVIGATION (92px desktop, 72px mobile/tablet) */}
      <header
        className="relative z-50 h-[72px] lg:h-[92px]"
        onMouseLeave={() => setOpenMega(null)}
      >
        <div className="mx-auto flex h-full max-w-[1380px] items-center justify-between px-5 lg:px-7">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
            <BrandMark size={28} tone="light" />
            <span className="whitespace-nowrap text-[16px] font-bold tracking-[0.14em] text-[#0F2329]">
              PRAMAN
            </span>
          </Link>

          {/* Desktop Center Floating Pill Bar */}
          <nav
            aria-label="Landing navigation"
            className="relative hidden items-center rounded-full bg-[#E4E9E9] p-1.5 lg:flex"
          >
            {(
              [
                { key: 'workflow', label: 'Workflow' },
                { key: 'routes', label: 'Routes' },
                { key: 'transparency', label: 'Transparency' },
              ] as Array<{ key: Exclude<MegaKey, null>; label: string }>
            ).map((item) => {
              const active = openMega === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onMouseEnter={() => {
                    lastHoverOpenRef.current = Date.now();
                    lastHoverKeyRef.current = item.key;
                    setOpenMega(item.key);
                  }}
                  onClick={() => {
                    if (
                      lastHoverKeyRef.current === item.key &&
                      Date.now() - lastHoverOpenRef.current < 600
                    ) {
                      return;
                    }
                    setOpenMega((cur) => (cur === item.key ? null : item.key));
                  }}
                  aria-expanded={active}
                  className={`relative whitespace-nowrap rounded-full px-5 py-2 text-[14px] font-medium transition ${
                    active ? 'text-white' : 'text-[#0F2329] hover:text-[#1769FF]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="slate-nav-pill"
                      transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      className="absolute inset-0 rounded-full bg-[#0F2329]"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
            <Link
              to="/payments"
              onMouseEnter={() => setOpenMega(null)}
              className="whitespace-nowrap rounded-full px-5 py-2 text-[14px] font-medium text-[#0F2329] transition hover:text-[#1769FF]"
            >
              Demo Store
            </Link>
            <Link
              to="/cases"
              onMouseEnter={() => setOpenMega(null)}
              className="whitespace-nowrap rounded-full px-5 py-2 text-[14px] font-medium text-[#0F2329] transition hover:text-[#1769FF]"
            >
              Cases
            </Link>
          </nav>

          {/* Right CTAs */}
          <div className="flex shrink-0 items-center gap-3">
            <Link
              to="/payments"
              className="whitespace-nowrap px-2 py-2 text-sm font-medium text-[#0F2329] transition hover:text-[#1769FF]"
            >
              Payments
            </Link>
            <Link
              to="/overview"
              className="hidden h-[46px] shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#0F2329] px-6 text-sm font-semibold text-white transition hover:bg-[#193841] lg:inline-flex"
            >
              Explore the dashboard
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0F2329] text-white lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Desktop Expanding Mega-Menu Panel */}
        <AnimatePresence>
          {openMega && (
            <div className="pointer-events-none absolute inset-x-0 top-[84px] z-50 hidden justify-center px-4 lg:flex">
              <motion.div
                key={openMega}
                initial={{ opacity: 0, y: -8, scale: 0.985 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.985 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
                className="pointer-events-auto w-[820px] max-w-[94vw] rounded-[28px] border border-[#E1E6E6] bg-white p-7 shadow-mega"
              >
              {openMega === 'workflow' && (
                <div className="grid grid-cols-12 gap-7">
                  <div className="col-span-6 space-y-2">
                    {[
                      {
                        title: 'Payments & Quick Notes',
                        desc: 'Flagged suggestions and counter bills.',
                        to: '/payments',
                        icon: ReceiptIndianRupee,
                      },
                      {
                        title: 'Hold Notice Intake',
                        desc: 'Upload notices or run bundled samples.',
                        to: '/cases',
                        icon: FolderLock,
                      },
                      {
                        title: 'Needs Attention Queue',
                        desc: 'Unconfirmed matches and missing files.',
                        to: '/attention',
                        icon: FileSearch,
                      },
                      {
                        title: 'Evidence Pack PDF',
                        desc: 'Server-side ReportLab pack with hashes.',
                        to: '/cases/case_demo_01',
                        icon: FileCheck2,
                      },
                    ].map((row) => (
                      <Link
                        key={row.title}
                        to={row.to}
                        onClick={() => setOpenMega(null)}
                        className="flex items-center gap-3.5 rounded-2xl p-2.5 transition hover:bg-[#F3F5F5]"
                      >
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3F5F5] text-[#0F2329]">
                          <row.icon className="h-5 w-5" />
                        </span>
                        <div>
                          <div className="text-sm font-semibold text-[#0F2329]">{row.title}</div>
                          <div className="text-xs text-[#4B5D60]">{row.desc}</div>
                        </div>
                      </Link>
                    ))}
                  </div>
                  <div className="col-span-6 flex flex-col justify-between rounded-2xl bg-[#0F2329] p-6 text-white">
                    <div>
                      <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-[#93C5FD]">
                        Sample Mobile Store
                      </span>
                      <h3 className="mt-4 text-xl font-bold leading-snug">
                        Payment → Quick Note → Hold Notice → Evidence Pack
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-slate-300">
                        Organise records cleanly without implying automatic unfreeze or legal outcomes.
                      </p>
                    </div>
                    <Link
                      to="/overview"
                      onClick={() => setOpenMega(null)}
                      className="mt-5 inline-flex w-fit items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#0F2329] hover:bg-slate-100"
                    >
                      Explore the dashboard
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              )}

              {openMega === 'routes' && (
                <div className="grid grid-cols-12 gap-6">
                  <div className="col-span-6 space-y-2">
                    <div className="px-2 text-xs font-semibold text-[#64748B]">
                      Official Process Routes
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteChoice('ROUTE_A');
                        scrollToSection('chapter-match');
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl p-2.5 text-left transition hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF4FF] text-[#1769FF]">
                        <Scale className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0F2329]">
                          Route A — MHA / NCRP-CFCFRMS
                        </div>
                        <div className="text-xs text-[#4B5D60]">
                          Police / cyber-cell-linked holds (02 Jan 2026 SOP).
                        </div>
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteChoice('ROUTE_B');
                        scrollToSection('chapter-match');
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl p-2.5 text-left transition hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#ECFDF5] text-[#059669]">
                        <CalendarClock className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0F2329]">
                          Route B — RBI 2026 Debit Hold
                        </div>
                        <div className="text-xs text-[#4B5D60]">
                          Bank-initiated holds (effective 1 Jul 2027).
                        </div>
                      </div>
                    </button>
                  </div>
                  <div className="col-span-6 space-y-2">
                    <div className="px-2 text-xs font-semibold text-[#64748B]">
                      Verification Rules
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setRouteChoice('ROUTE_C');
                        scrollToSection('chapter-match');
                      }}
                      className="flex w-full items-center gap-3.5 rounded-2xl p-2.5 text-left transition hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F3F5F5] text-[#0F2329]">
                        <FileText className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0F2329]">
                          Route C — Unknown Notice
                        </div>
                        <div className="text-xs text-[#4B5D60]">
                          Refuses to guess unverified deadlines.
                        </div>
                      </div>
                    </button>
                    <Link
                      to="/cases/case_demo_01"
                      onClick={() => setOpenMega(null)}
                      className="flex items-center gap-3.5 rounded-2xl p-2.5 transition hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFFBEB] text-[#B45309]">
                        <FolderLock className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="text-sm font-semibold text-[#0F2329]">
                          Open Demo Case (case_demo_01)
                        </div>
                        <div className="text-xs text-[#4B5D60]">
                          Inspect live matching, timeline, and PDF output.
                        </div>
                      </div>
                    </Link>
                  </div>
                </div>
              )}

              {openMega === 'transparency' && (
                <div className="grid grid-cols-12 gap-5">
                  <div className="col-span-5 space-y-2">
                    <Link
                      to="/privacy"
                      onClick={() => setOpenMega(null)}
                      className="flex items-center gap-3 rounded-2xl p-2.5 hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F5F5]">
                        <ShieldCheck className="h-5 w-5 text-[#1769FF]" />
                      </span>
                      <span className="text-sm font-semibold">Privacy & AI Consent</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => scrollToSection('boundaries-section')}
                      className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left hover:bg-[#F3F5F5]"
                    >
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F3F5F5]">
                        <Lock className="h-5 w-5 text-[#0F2329]" />
                      </span>
                      <span className="text-sm font-semibold">What Praman Does Not Do</span>
                    </button>
                  </div>
                  <div className="col-span-7 grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-[#1769FF] p-4 text-white">
                      <div className="text-sm font-bold">Honest AI Fallback</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-blue-100">
                        Pre-recorded analysis matches only SHA-256 sample files; unknown uploads open blank manual fields.
                      </p>
                    </div>
                    <div className="rounded-2xl bg-[#0F2329] p-4 text-white">
                      <div className="text-sm font-bold">Prompt-Injection Safe</div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                        Uploaded text is isolated as untrusted data with strict schema checks and zero model tool access.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Mobile Full-Width Dropdown Sheet (matches Slate step_196_shot_2) */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.div
              key="mobile-drawer"
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-x-0 top-[72px] z-50 rounded-b-[28px] border-b border-[#E1E6E6] bg-white px-5 pb-6 pt-3 shadow-mega lg:hidden"
            >
              <div className="divide-y divide-[#F1F5F5]">
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      setMobileAccordion((v) => (v === 'workflow' ? null : 'workflow'))
                    }
                    className="flex w-full items-center justify-between py-3.5 text-xl font-bold text-[#0F2329]"
                  >
                    Workflow
                    <ChevronDown
                      className={`h-5 w-5 transition ${mobileAccordion === 'workflow' ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {mobileAccordion === 'workflow' && (
                    <div className="space-y-2 pb-3 pl-2 text-sm text-[#4B5D60]">
                      <Link to="/payments" className="block py-1">
                        Payments & Quick Notes
                      </Link>
                      <Link to="/cases" className="block py-1">
                        Hold Notice Cases
                      </Link>
                      <Link to="/attention" className="block py-1">
                        Needs Attention
                      </Link>
                    </div>
                  )}
                </div>

                <div>
                  <button
                    type="button"
                    onClick={() => setMobileAccordion((v) => (v === 'routes' ? null : 'routes'))}
                    className="flex w-full items-center justify-between py-3.5 text-xl font-bold text-[#0F2329]"
                  >
                    Routes
                    <ChevronDown
                      className={`h-5 w-5 transition ${mobileAccordion === 'routes' ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {mobileAccordion === 'routes' && (
                    <div className="space-y-2 pb-3 pl-2 text-sm text-[#4B5D60]">
                      <button
                        type="button"
                        onClick={() => scrollToSection('chapter-match')}
                        className="block py-1 text-left"
                      >
                        Route A — MHA / NCRP-CFCFRMS
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollToSection('chapter-match')}
                        className="block py-1 text-left"
                      >
                        Route B — RBI 2026 Directions
                      </button>
                    </div>
                  )}
                </div>

                <Link
                  to="/privacy"
                  onClick={() => setMobileMenuOpen(false)}
                  className="block py-3.5 text-xl font-bold text-[#0F2329]"
                >
                  Privacy & Data
                </Link>
              </div>

              <div className="mt-4 space-y-2.5">
                <Link
                  to="/overview"
                  onClick={() => setMobileMenuOpen(false)}
                  className="slate-pill-primary w-full"
                >
                  Explore the dashboard
                </Link>
                <a
                  href="#how-it-works"
                  onClick={(e) => {
                    e.preventDefault();
                    scrollToSection('how-it-works');
                  }}
                  className="slate-pill-secondary w-full"
                >
                  See how it works
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </header>

      {/* Scroll-Reactive Sticky Top-Right Controls (Slate's scrolled menu circle + CTA pill) */}
      <AnimatePresence>
        {scrolledPastHero && !mobileMenuOpen && (
          <motion.div
            key="sticky-corner-cta"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.2 }}
            className="fixed right-5 top-5 z-40 hidden items-center gap-2.5 md:flex"
          >
            <button
              type="button"
              onClick={() => setOpenMega((cur) => (cur ? null : 'workflow'))}
              aria-label="Open quick navigation menu"
              className={`flex h-12 w-12 items-center justify-center rounded-full text-white transition duration-300 hover:scale-105 ${
                onDarkSurface ? 'bg-[#16A36A] shadow-emerald' : 'bg-[#0F2329] shadow-float'
              }`}
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
            <Link
              to="/overview"
              className={`inline-flex h-12 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-6 text-sm font-semibold text-white transition duration-300 ${
                onDarkSurface
                  ? 'bg-[#16A36A] shadow-emerald hover:bg-[#15803D]'
                  : 'bg-[#0F2329] shadow-float hover:bg-[#1769FF]'
              }`}
            >
              Explore the dashboard
            </Link>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Bottom Chapter Scrubber (`Record | Match | Prepare`) with live sliding playhead needle */}
      <AnimatePresence>
        {showScrubber && (
          <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 hidden justify-center px-4 md:flex">
            <motion.div
              key="chapter-scrubber"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              transition={{ duration: 0.22 }}
              className="pointer-events-auto relative flex items-center gap-1 rounded-full bg-[#0F2329] p-1.5 shadow-float"
              role="navigation"
              aria-label="Workflow chapters"
            >
              {/* Tactile emerald scroll-synced indicator needle */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-2.5 bottom-0 z-20 flex flex-col items-center transition-[left] duration-150 ease-out"
                style={{ left: `${10 + chapterProgress * 80}%` }}
              >
                <span className="h-2.5 w-2 rounded-sm bg-[#22C55E] shadow-sm" />
                <span className="w-[1.5px] flex-1 bg-[#22C55E]/85" />
              </div>
            {(
              [
                { key: 'record', label: 'Record' },
                { key: 'match', label: 'Match' },
                { key: 'prepare', label: 'Prepare' },
              ] as Array<{ key: ChapterKey; label: string }>
            ).map((ch, idx) => {
              const active = activeChapter === ch.key;
              return (
                <div key={ch.key} className="flex items-center">
                  <button
                    type="button"
                    onClick={() => scrollToSection(`chapter-${ch.key}`)}
                    className={`relative rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                      active ? 'text-[#0F2329]' : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="scrubber-active-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-full bg-white"
                      />
                    )}
                    <span className="relative z-10">{ch.label}</span>
                  </button>
                  {idx < 2 && (
                    <div className="mx-1.5 flex items-center gap-1.5 px-1" aria-hidden="true">
                      <span className="h-2.5 w-px bg-white/25" />
                      <span className="h-1.5 w-px bg-white/20" />
                      <span className="h-2.5 w-px bg-white/25" />
                    </div>
                  )}
                </div>
              );
            })}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <main id="landing-main">
        {/* SECTION 1: HERO (Slate light off-white canvas, left-aligned display H1 + 3-card interactive stage) */}
        <section className="hero-section mx-auto max-w-[1260px] px-5 pb-14 pt-3 md:px-10 md:pb-20 md:pt-5">
          <div className="max-w-[660px]">
            <h1 className="text-[38px] font-bold leading-[1.03] tracking-[-0.035em] text-[#0F2329] sm:text-[50px] lg:text-[58px]">
              {['Every', 'payment', 'deserves', 'a', 'clear', 'record.'].map((word, idx) => (
                <span key={idx} className="inline-block overflow-hidden pb-1 align-bottom">
                  <span className="hero-word inline-block">{word}</span>
                  {idx < 5 ? '\u00A0' : ''}
                </span>
              ))}
            </h1>
            <p className="mt-3 max-w-[540px] text-[15px] leading-relaxed text-[#4B5D60] sm:text-[16px]">
              When a UPI payment is questioned or held, scrambling for bills and dates should not add another crisis. Praman keeps payment records, quick notes, hold notices, and source-backed evidence packs organised in one calm workspace.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link to="/overview" className="slate-pill-primary">
                Explore the dashboard
              </Link>
              <a
                href="#how-it-works"
                onClick={(e) => {
                  e.preventDefault();
                  scrollToSection('how-it-works');
                }}
                className="slate-pill-secondary"
              >
                See how it works
              </a>
            </div>
          </div>

          <Suspense
            fallback={
              <div className="mx-auto mt-10 h-[380px] w-full max-w-[960px] rounded-[30px] bg-white/70" />
            }
          >
            <HeroComposition />
          </Suspense>

          <p className="mt-2 text-center text-xs text-[#64748B]">
            Independent concept prototype created as a portfolio project. Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.
          </p>
        </section>

        {/* SECTION 2: MANIFESTO + FACT-BASED CAPABILITY MARQUEE */}
        <section id="how-it-works" className="py-14 md:py-20">
          <div className="slate-reveal mx-auto max-w-[820px] px-5 text-center">
            <h2 className="pull-quote text-3xl font-bold leading-[1.15] tracking-[-0.03em] text-[#0F2329] sm:text-[40px]">
              “Built for small merchants responding to UPI payment holds with structured proof, clear timelines, and honest disclosures.”
            </h2>
          </div>

          <div className="marquee-shell mt-12 overflow-hidden py-2">
            <div className="marquee-track gap-4 px-2">
              {[...MARQUEE_ITEMS, ...MARQUEE_ITEMS].map((item, idx) => (
                <div
                  key={`${item.title}-${idx}`}
                  className="flex w-[265px] shrink-0 items-center gap-3.5 rounded-2xl border border-[#E1E6E6] bg-white px-4 py-3.5 shadow-sm"
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#0F2329] text-white">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[#0F2329]">{item.title}</div>
                    <div className="truncate text-xs text-[#64748B]">{item.sub}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* WORKFLOW CHAPTERS ZONE */}
        <div className="chapters-zone space-y-20 md:space-y-28">
          {/* CHAPTER 1: RECORD — Warm Amber Rounded Showcase (Slate Brand Hub aesthetic) */}
          <section id="chapter-record" className="mx-auto max-w-[1040px] px-5">
            <div className="slate-reveal rounded-[32px] bg-[#F4CF47] p-7 text-[#0F2329] shadow-amberhub sm:p-10 md:p-12">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#0F2329]/80">
                    Record &amp; Quick Notes
                  </div>
                  <h2 className="mt-3 max-w-[540px] text-3xl font-bold leading-[1.1] tracking-[-0.03em] sm:text-[40px]">
                    Capture context once. Every flagged payment stays ready for review.
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModal('hub')}
                  aria-label="Inspect flagging rules and quick note details"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0F2329] text-white transition hover:scale-105"
                >
                  <ArrowUpRight className="h-5 w-5" />
                </button>
              </div>

              <div className="mt-8 grid gap-5 md:grid-cols-12">
                <div className="rounded-3xl bg-white p-6 shadow-sm md:col-span-7">
                  <div className="text-xs font-semibold text-[#64748B]">
                    Sample Mobile Store · Quick Note Tags
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {['Phone', 'Accessory', 'Repair', 'Recharge', 'Other'].map((chip) => {
                      const active = selectedChip === chip;
                      return (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setSelectedChip(chip)}
                          className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                            active
                              ? 'bg-[#0F2329] text-white'
                              : 'bg-[#F3F5F5] text-[#0F2329] hover:bg-[#E1E6E6]'
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-5 rounded-2xl border border-[#E1E6E6] bg-[#F8FAFA] p-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold text-[#0F2329]">
                        UPI20261217904521
                      </span>
                      <span className="font-bold tabular-nums text-[#0F2329]">₹24,999</span>
                    </div>
                    <p className="mt-2 text-xs text-[#4B5D60]">
                      Category: <strong className="text-[#0F2329]">{selectedChip}</strong> — Counter
                      handover with retail bill. Notes added after 24 hours automatically carry an{' '}
                      <strong>Added later</strong> server timestamp.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col justify-between rounded-3xl bg-white p-6 shadow-sm md:col-span-5">
                  <div>
                    <span className="inline-block rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#B45309]">
                      Worth a quick note
                    </span>
                    <h3 className="mt-3 text-base font-bold text-[#0F2329]">
                      Deterministic rules, never fraud labels
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-[#4B5D60]">
                      Compares amounts against a rolling 60-day 95th percentile once 30 prior payments exist, checks IST store hours, repeated masked payers, and identical bursts.
                    </p>
                  </div>
                  <Link
                    to="/payments"
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769FF] hover:underline"
                  >
                    Try on Payments ledger
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 2: MATCH — Split Ice-Teal Intake + Route Switcher + GSAP Timeline Bars */}
          <section id="chapter-match" className="mx-auto max-w-[1140px] space-y-20 px-5">
            {/* 2a: Split Notice Intake & Classification */}
            <div className="slate-reveal grid items-center gap-8 md:grid-cols-12">
              <div className="rounded-[32px] bg-[#BCEBF2] p-7 shadow-iceteal md:col-span-6 md:p-9">
                <div className="rounded-3xl bg-white p-5 shadow-paper">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono font-semibold text-[#0F2329]">
                      sample_police_hold_notice.pdf
                    </span>
                    <span className="rounded-full bg-[#EEF4FF] px-2.5 py-0.5 font-semibold text-[#1769FF]">
                      SHA-256 sample
                    </span>
                  </div>
                  <div className="mt-4 space-y-2.5 border-t border-[#E1E6E6] pt-4 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Suggested route</span>
                      <span className="font-semibold text-[#0F2329]">Route A · MHA NCRP</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Disputed amount</span>
                      <span className="font-semibold tabular-nums text-[#0F2329]">₹24,999</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#64748B]">Analysis mode</span>
                      <span className="font-semibold text-[#B45309]">Pre-recorded sample</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-6 md:pl-6">
                <h2 className="text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-[#0F2329] sm:text-[38px]">
                  Classify hold notices carefully without guessing legal status.
                </h2>
                <p className="mt-4 text-[15px] leading-relaxed text-[#4B5D60]">
                  Upload a PDF, PNG, or JPEG notice, or open a bundled sample. Praman checks file signatures, treats document text as untrusted data, and lets the merchant confirm or override every extracted field.
                </p>
                <div className="mt-6 flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setDetailModal('notice')}
                    aria-label="Inspect notice intake security and AI consent"
                    className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0F2329] text-white transition hover:scale-105"
                  >
                    <ArrowUpRight className="h-5 w-5" />
                  </button>
                  <Link to="/cases" className="slate-pill-secondary px-5 py-2.5 text-xs">
                    Open Cases workspace
                  </Link>
                </div>
              </div>
            </div>

            {/* 2b: Interactive Route Switcher (mirrors Slate 16:9 | 4:5 | 9:16 pill switcher) */}
            <div className="slate-reveal mx-auto max-w-[760px]">
              <div className="mb-6 text-center">
                <h3 className="text-2xl font-bold tracking-[-0.03em] text-[#0F2329] sm:text-3xl">
                  Separate verified rules for every notice route
                </h3>
              </div>

              <div className="overflow-hidden rounded-[32px] border border-[#E1E6E6] bg-white p-6 shadow-soft sm:p-8">
                <div className="mx-auto flex w-fit flex-wrap items-center justify-center gap-1 rounded-full bg-[#F3F5F5] p-1.5">
                  {(['ROUTE_A', 'ROUTE_B', 'ROUTE_C'] as RouteChoice[]).map((key) => {
                    const active = routeChoice === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setRouteChoice(key)}
                        className={`relative rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                          active ? 'text-white' : 'text-[#4B5D60] hover:text-[#0F2329]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="route-switch-pill"
                            transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                            className="absolute inset-0 rounded-full bg-[#0F2329]"
                          />
                        )}
                        <span className="relative z-10">{ROUTE_SUMMARIES[key].label}</span>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={routeChoice}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.2 }}
                    className="mt-6"
                  >
                    <div className="text-xs font-semibold text-[#1769FF]">
                      {ROUTE_SUMMARIES[routeChoice].effective}
                    </div>
                    <h4 className="mt-1.5 text-xl font-bold text-[#0F2329]">
                      {ROUTE_SUMMARIES[routeChoice].title}
                    </h4>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#4B5D60]">
                      {ROUTE_SUMMARIES[routeChoice].body}
                    </p>
                    <div className="mt-5 flex flex-wrap gap-2">
                      {ROUTE_SUMMARIES[routeChoice].chips.map((chip) => (
                        <span
                          key={chip}
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${ROUTE_SUMMARIES[routeChoice].tone}`}
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* 2c: Horizontal Scrubbed Timeline Bars (Slate step_16_shot_10 signature band) */}
            <div className="timeline-bars-band relative overflow-hidden rounded-[32px] border border-[#E1E6E6] bg-white py-10 shadow-soft">
              <div className="mb-6 flex items-center justify-between px-6 sm:px-10">
                <div>
                  <span className="text-xs font-semibold text-[#1769FF]">
                    Source-backed regulatory windows
                  </span>
                  <h3 className="mt-1 text-lg font-bold text-[#0F2329]">
                    Clear distinction between submission, police reference, and grievance timelines
                  </h3>
                </div>
                <span className="hidden rounded-full bg-[#0F2329] px-3 py-1 font-mono text-xs font-semibold text-white sm:inline-block">
                  7d · 15d · 30d
                </span>
              </div>

              <div className="relative space-y-3 overflow-hidden px-4 pb-3 pt-9">
                {/* Live vertical playhead marker behind bar labels so text stays razor-legible */}
                <div
                  aria-hidden="true"
                  className="timeline-playhead pointer-events-none absolute bottom-1 right-[18%] top-0 z-0 hidden flex-col items-center sm:flex"
                >
                  <span className="whitespace-nowrap rounded-full bg-[#0F2329] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white shadow-soft">
                    Day 15 · Review
                  </span>
                  <span className="mt-1 h-2 w-2 rounded-full bg-[#0F2329]" />
                  <span className="w-[1.5px] flex-1 bg-[#0F2329]/35" />
                </div>

                <div className="timeline-bar-1 timeline-grad-cobalt relative z-10 flex h-12 w-[78%] items-center justify-end whitespace-nowrap rounded-full px-5 text-xs font-semibold text-white">
                  7 days — Bank submission / explanation window
                </div>
                <div className="timeline-bar-2 timeline-grad-pine relative z-10 flex h-12 w-[90%] items-center justify-end whitespace-nowrap rounded-full px-5 text-xs font-semibold text-white">
                  15 days — Investigating Officer review / escalation
                </div>
                <div className="timeline-bar-3 timeline-grad-emerald relative z-10 flex h-12 w-[84%] items-center justify-end whitespace-nowrap rounded-full px-5 text-xs font-semibold text-white">
                  30 days — Police reference check &amp; separate grievance SLA
                </div>
              </div>
            </div>
          </section>

          {/* CHAPTER 3: PREPARE — Interactive Matching & Checklist Workbench */}
          <section id="chapter-prepare" className="mx-auto max-w-[1040px] px-5">
            <div className="slate-reveal grid gap-6 md:grid-cols-12">
              {/* Left Interactive Status Card */}
              <div className="md:col-span-5">
                <TiltSurface maxTilt={3.5} className="h-full rounded-[32px] bg-[#F4CF47] p-6 shadow-amberhub">
                  <div className="h-full rounded-3xl bg-white p-5 shadow-paper">
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#5A6D72]">
                      <span>Interactive checklist</span>
                      <span className="text-[#0F2329]">
                        <AnimatedCounter value={checkedCount} duration={0.35} /> of 6 items
                      </span>
                    </div>
                    <ProgressBar
                      current={checkedCount}
                      total={6}
                      tone="emerald"
                      className="mt-2.5"
                      label="Interactive checklist completeness"
                    />
                    <div className="mt-4 space-y-2">
                      {[
                        { key: 'payment', label: 'Payment record' },
                        { key: 'bill', label: 'Bill or invoice' },
                        { key: 'item', label: 'Item or service description' },
                        { key: 'note', label: 'Merchant note' },
                        { key: 'notice', label: 'Notice copy' },
                        { key: 'delivery', label: 'Delivery or pickup record' },
                      ].map((row) => {
                        const on = workbenchChecks[row.key];
                        return (
                          <motion.button
                            key={row.key}
                            type="button"
                            whileTap={{ scale: 0.985 }}
                            onClick={() =>
                              setWorkbenchChecks((prev) => ({ ...prev, [row.key]: !prev[row.key] }))
                            }
                            className="flex w-full items-center justify-between rounded-xl border border-[#F1F5F5] px-3 py-2 text-left text-xs transition hover:border-[#E1E6E6] hover:bg-[#F8FAFA]"
                          >
                            <span className={on ? 'font-semibold text-[#0F2329]' : 'text-[#5A6D72]'}>
                              {row.label}
                            </span>
                            <motion.span
                              animate={{ scale: on ? [1, 1.18, 1] : 1 }}
                              transition={{ duration: 0.25 }}
                              className={`flex h-5 w-5 items-center justify-center rounded-full transition-colors ${
                                on ? 'bg-[#16A36A] text-white' : 'bg-[#F3F5F5] text-[#94A3B8]'
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={2.5} />
                            </motion.span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </TiltSurface>
              </div>

              {/* Right Workbench Matching Summary with ambient role cursors + day scrubber */}
              <div className="relative flex flex-col justify-between overflow-hidden rounded-[32px] border border-[#E1E6E6] bg-white p-7 shadow-soft md:col-span-7 md:p-9">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-[#1769FF]">
                      Deterministic matching &amp; mismatch check
                    </div>
                    <div aria-hidden="true" className="hidden items-center gap-2 sm:flex">
                      <span className="cursor-drift-a inline-flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-[11px] font-semibold text-[#157850] shadow-soft">
                        <MousePointer2 className="h-3 w-3" />
                        Merchant
                      </span>
                      <span className="cursor-drift-b inline-flex items-center gap-1 rounded-full bg-[#EEF4FF] px-2.5 py-1 text-[11px] font-semibold text-[#1769FF] shadow-soft">
                        <MousePointer2 className="h-3 w-3" />
                        Bank Desk
                      </span>
                    </div>
                  </div>
                  <h2 className="mt-3 max-w-[480px] text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-[#0F2329]">
                    Confirm matches yourself. Catch gaps before you send.
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-[#4B5D60]">
                    Every candidate is ranked in strict order: exact UPI reference, transaction ID, then same amount within 24 hours. Possible matches never auto-confirm, and mismatches display expected versus found values with clear source attribution.
                  </p>
                </div>

                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl bg-[#F3F5F5] p-4 transition hover:-translate-y-0.5 hover:shadow-soft">
                    <div className="text-[11px] font-semibold text-[#5A6D72]">Tier 1 Match</div>
                    <div className="mt-1 font-mono text-xs font-bold text-[#0F2329]">
                      UPI20261217904521
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-[#157850]">Exact reference</div>
                  </div>
                  <div className="rounded-2xl bg-[#FEF9E3] p-4 transition hover:-translate-y-0.5 hover:shadow-amberhub">
                    <div className="text-[11px] font-semibold text-[#7A5908]">Tier 3 Possible</div>
                    <div className="mt-1 font-mono text-xs font-bold text-[#0F2329]">
                      2 candidates · ₹18,500
                    </div>
                    <div className="mt-1 text-[11px] font-semibold text-[#7A5908]">Manual confirm required</div>
                  </div>
                </div>

                {/* Interactive milestone scrubber */}
                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 rounded-full bg-[#F3F5F5] p-1.5">
                  {([0, 7, 15, 30] as const).map((day) => {
                    const active = timelineDay === day;
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => setTimelineDay(day)}
                        className={`relative flex-1 whitespace-nowrap rounded-full px-3 py-1.5 font-mono text-[11px] font-semibold transition ${
                          active ? 'text-white' : 'text-[#4B5D60] hover:text-[#0F2329]'
                        }`}
                      >
                        {active && (
                          <motion.span
                            layoutId="workbench-day-pill"
                            transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                            className="absolute inset-0 rounded-full bg-[#0F2329]"
                          />
                        )}
                        <span className="relative z-10">Day {day}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2.5 text-center text-[11px] font-medium text-[#5A6D72]">
                  {timelineDay === 0
                    ? 'Day 0 — Log payment note, bill, and notice reference.'
                    : timelineDay === 7
                      ? 'Day 7 — Bank submission / customer explanation window checkpoint.'
                      : timelineDay === 15
                        ? 'Day 15 — Investigating Officer review / escalation check.'
                        : 'Day 30 — Separate police-reference check & Nodal Officer grievance SLA.'}
                </p>
              </div>
            </div>
          </section>
        </div>

        {/* SECTION 4: FULL-BLEED DARK BAND WITH INLINE PILL CHIPS & ATMOSPHERE */}
        <section className="dark-invert-zone dark-band-atmosphere relative mt-24 overflow-hidden px-5 py-24 text-white md:mt-32 md:py-32">
          <div className="footer-grid-overlay pointer-events-none absolute inset-0 opacity-60" aria-hidden="true" />
          <div className="slate-reveal relative z-10 mx-auto max-w-[960px] text-center">
            <h2 className="text-4xl font-bold leading-[1.14] tracking-[-0.035em] sm:text-6xl">
              One{' '}
              <span className="dark-chip-left inline-flex translate-y-[-4px] items-center rounded-2xl bg-[#F4CF47] px-3.5 py-1.5 align-middle text-base font-bold text-[#0F2329] shadow-amberhub sm:text-xl">
                UPI
              </span>{' '}
              home{' '}
              <span className="dark-chip-right inline-flex translate-y-[-4px] items-center rounded-2xl bg-[#1769FF] px-3.5 py-1.5 align-middle text-base font-bold text-white shadow-cobalt sm:text-xl">
                Notice
              </span>{' '}
              for every evidence pack.
            </h2>
            <p className="mx-auto mt-6 max-w-[540px] text-sm leading-relaxed text-slate-300 sm:text-base">
              Payment details, merchant notes, SHA-256 document hashes, mismatches, and official source timelines live together in one reviewable ReportLab PDF.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link
                to="/overview"
                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#1769FF] px-6 py-3.5 text-sm font-semibold text-white shadow-cobalt transition hover:bg-[#2F7BFF]"
              >
                Explore the dashboard
              </Link>
              <button
                type="button"
                onClick={() => setDetailModal('pack')}
                className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-white/20 bg-white/5 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-white/10"
              >
                Inspect PDF sections
                <ArrowUpRight className="h-4 w-4" />
              </button>
            </div>

            {/* Framed dark showcase card underneath with subtle 3D hover tilt */}
            <TiltSurface maxTilt={3} className="mx-auto mt-14 max-w-[780px] rounded-[28px] border border-white/15 bg-[#152D35] p-6 text-left shadow-float sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="text-xs font-semibold text-[#93C5FD]">
                    Server-side ReportLab Output
                  </div>
                  <div className="mt-1 text-lg font-bold text-white">
                    Structured Evidence Pack for Merchant Review
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailModal('pack')}
                  aria-label="Expand evidence pack summary"
                  className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#0F2329] transition hover:scale-105"
                >
                  <ArrowUpRight className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-5 grid gap-4 sm:grid-cols-3">
                <div className="rounded-2xl bg-white/5 p-4 transition hover:bg-white/10">
                  <div className="text-[11px] text-slate-300">Origin Labels</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    Merchant vs Sample vs AI
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 p-4 transition hover:bg-white/10">
                  <div className="text-[11px] text-slate-300">File Integrity</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    Full SHA-256 Fingerprints
                  </div>
                </div>
                <div className="rounded-2xl bg-white/5 p-4 transition hover:bg-white/10">
                  <div className="text-[11px] text-slate-300">Timeline Sources</div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    MHA SOP &amp; RBI Circulars
                  </div>
                </div>
              </div>
            </TiltSurface>
          </div>
        </section>

        {/* SECTION 5: PRODUCT SURFACES TRIO WITH RICH MINIATURE UI MOCKUPS */}
        <section className="mx-auto max-w-[1140px] px-5 py-20 md:py-28">
          <div className="slate-reveal flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <h2 className="max-w-[500px] text-3xl font-bold leading-[1.1] tracking-[-0.03em] text-[#0F2329] sm:text-4xl">
              Everything your store needs, organised in one workspace.
            </h2>
            <Link to="/overview" className="slate-pill-secondary shrink-0 px-5 py-2.5 text-xs">
              Open workspace
            </Link>
          </div>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {/* Trio Card 1: Payments Feed Mini UI */}
            <TiltSurface maxTilt={4} className="h-full rounded-[24px]">
              <Link
                to="/payments"
                className="group slate-card flex h-full flex-col overflow-hidden p-4 transition duration-200 hover:shadow-mega"
              >
                <div className="relative h-48 overflow-hidden rounded-2xl bg-[#0F2329] p-4 text-white">
                  <div className="rounded-xl border border-white/12 bg-[#163038] p-3 shadow-md transition-transform duration-300 group-hover:-translate-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="min-w-0 truncate font-mono text-slate-200">
                        UPI20261217904521
                      </span>
                      <span className="shrink-0 font-bold tabular-nums">₹24,999</span>
                    </div>
                    <span className="mt-2 inline-block rounded-full bg-[#F4CF47] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F2329]">
                      Worth a quick note
                    </span>
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5 rounded-xl bg-white p-2.5 text-[#0F2329] shadow-paper transition-transform duration-300 group-hover:translate-x-1">
                    {['Phone', 'Accessory', 'Repair'].map((tag, i) => (
                      <span
                        key={tag}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          i === 0 ? 'bg-[#0F2329] text-white' : 'bg-[#F3F5F5] text-[#4B5D60]'
                        }`}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="flex flex-1 flex-col justify-between px-2 pb-2 pt-5">
                  <div>
                    <h3 className="text-lg font-bold text-[#0F2329]">Payments Feed</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#4B5D60]">
                      Search 60 seeded demo payments, review deterministic flags, and save quick notes with server timestamps.
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769FF]">
                    Open Payments
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            </TiltSurface>

            {/* Trio Card 2: Case Workspace Mini UI */}
            <TiltSurface maxTilt={4} className="h-full rounded-[24px]">
              <Link
                to="/cases"
                className="group slate-card flex h-full flex-col overflow-hidden p-4 transition duration-200 hover:shadow-mega"
              >
                <div className="relative h-48 overflow-hidden rounded-2xl bg-[#BCEBF2] p-4 text-[#0F2329]">
                  <div className="flex items-center gap-1 rounded-full bg-white/85 p-1 text-[11px] font-semibold shadow-sm">
                    <span className="rounded-full bg-[#0F2329] px-2.5 py-0.5 text-white">Notice</span>
                    <span className="px-2 py-0.5 text-[#4B5D60]">Match</span>
                    <span className="px-2 py-0.5 text-[#4B5D60]">PDF</span>
                  </div>
                  <div className="paper-fold relative mt-3 rounded-xl bg-white p-3.5 shadow-paper transition-transform duration-300 group-hover:-translate-y-1">
                    <div className="font-mono text-[11px] font-semibold text-[#0F2329]">case_demo_01</div>
                    <div className="mt-1 text-[11px] text-[#4B5D60]">Route A · MHA NCRP SOP</div>
                    <div className="mt-2.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E7EBEB]">
                        <div className="h-full w-2/3 rounded-full bg-[#16A36A]" />
                      </div>
                      <span className="text-[11px] font-semibold text-[#157850]">4/6</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-1 flex-col justify-between px-2 pb-2 pt-5">
                  <div>
                    <h3 className="text-lg font-bold text-[#0F2329]">Case Workspace</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#4B5D60]">
                      Move calmly through notice preview, field edits, matching confirmation, timelines, and ReportLab PDF export.
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769FF]">
                    Open Cases
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            </TiltSurface>

            {/* Trio Card 3: Needs Attention Mini UI */}
            <TiltSurface maxTilt={4} className="h-full rounded-[24px]">
              <Link
                to="/attention"
                className="group slate-card flex h-full flex-col overflow-hidden p-4 transition duration-200 hover:shadow-mega"
              >
                <div className="relative h-48 overflow-hidden rounded-2xl bg-[#D9E2FE] p-4 text-[#0F2329]">
                  <div className="space-y-2 transition-transform duration-300 group-hover:-translate-y-1">
                    <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5 text-[11px] shadow-sm">
                      <span className="font-semibold">Missing invoice</span>
                      <span className="rounded-full bg-[#FEF9E3] px-2 py-0.5 font-semibold text-[#7A5908]">4/6</span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-white px-3 py-2.5 text-[11px] shadow-sm">
                      <span className="font-semibold">IO review window</span>
                      <span className="rounded-full bg-[#EEF4FF] px-2 py-0.5 font-semibold text-[#1769FF]">25 Dec</span>
                    </div>
                    <div className="flex items-center justify-between rounded-xl bg-white/90 px-3 py-2.5 text-[11px] shadow-sm">
                      <span className="font-semibold">Quick note pending</span>
                      <span className="rounded-full bg-[#E7EBEB] px-2 py-0.5 font-semibold text-[#0F2329]">₹24,999</span>
                    </div>
                  </div>
                </div>
                <div className="flex flex-1 flex-col justify-between px-2 pb-2 pt-5">
                  <div>
                    <h3 className="text-lg font-bold text-[#0F2329]">Needs Attention</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#4B5D60]">
                      One ranked queue gathering unconfirmed notices, missing documents, upcoming dates, and un-noted flags.
                    </p>
                  </div>
                  <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1769FF]">
                    Open Queue
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                  </div>
                </div>
              </Link>
            </TiltSurface>
          </div>

          {/* Split Directory — Privacy, AI Consent & What Praman Does NOT Do */}
          <div id="boundaries-section" className="mt-24 grid gap-10 md:grid-cols-12">
            <div className="md:col-span-5">
              <h2 className="text-3xl font-bold leading-[1.12] tracking-[-0.03em] text-[#0F2329]">
                Transparent privacy controls and clear product boundaries.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-[#4B5D60]">
                Praman organises documentation for merchant review. It never pretends to unfreeze accounts, reverse payments, or replace legal and official grievance channels.
              </p>
              <Link to="/privacy" className="slate-pill-secondary mt-6 px-5 py-2.5 text-xs">
                Privacy &amp; Data settings
              </Link>
            </div>

            <div className="space-y-3 md:col-span-7">
              {[
                {
                  title: 'No automatic unfreeze or guilt claims',
                  desc: 'Does not release held funds, decide fraud, or guarantee acceptance by any bank or police authority.',
                  to: '/privacy',
                },
                {
                  title: 'Explicit consent before external AI calls',
                  desc: 'Unknown uploads show blank manual fields unless you configure an API key and grant consent.',
                  to: '/privacy',
                },
                {
                  title: 'Signature-validated local file storage',
                  desc: 'Accepts PDF, PNG, JPEG up to 5 MB stored under UUID names outside public directories.',
                  to: '/cases',
                },
                {
                  title: 'One-click demo reset for Sample Mobile Store',
                  desc: 'Restore the 60 seeded transactions and wipe runtime uploads/reports cleanly anytime.',
                  to: '/privacy',
                },
              ].map((row) => (
                <Link
                  key={row.title}
                  to={row.to}
                  className="group flex items-center justify-between gap-4 rounded-2xl border border-[#E1E6E6] bg-white p-4 transition hover:border-[#CBD5D5] hover:shadow-soft"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0F2329]">{row.title}</div>
                    <div className="mt-0.5 text-xs text-[#4B5D60]">{row.desc}</div>
                  </div>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F3F5F5] text-[#0F2329] transition group-hover:bg-[#0F2329] group-hover:text-white">
                    <ArrowRight className="h-4 w-4" />
                  </span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 6: DARK CLOSING CTA + FLOATING WHITE FOOTER OVER ARCHITECTURAL PATTERN */}
        <section className="footer-backdrop relative overflow-hidden pt-20 text-white">
          <div className="footer-grid-overlay pointer-events-none absolute inset-0" aria-hidden="true" />

          <div className="relative z-10 mx-auto max-w-[760px] px-5 pb-16 text-center">
            <h2 className="text-4xl font-bold leading-[1.08] tracking-[-0.035em] sm:text-5xl">
              Walk through the complete merchant workflow.
            </h2>
            <p className="mx-auto mt-4 max-w-[440px] text-sm leading-relaxed text-slate-300">
              Start from the seeded Sample Mobile Store ledger or open a bundled sample notice to generate your first evidence pack PDF.
            </p>
            <div className="mt-7">
              <Link
                to="/overview"
                className="inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full bg-[#16A36A] px-7 py-3.5 text-sm font-semibold text-white shadow-emerald transition hover:bg-[#15803D]"
              >
                Explore the dashboard
              </Link>
            </div>
          </div>

          {/* Floating Rounded White Footer Sheet (Slate step_29_shot_7 signature footer) */}
          <div className="relative z-10 mx-auto max-w-[1220px] px-4 pb-8 sm:px-8">
            <div className="rounded-[32px] bg-white p-8 text-[#0F2329] shadow-mega sm:p-12">
              <div className="grid gap-8 sm:grid-cols-2 md:grid-cols-4">
                <div>
                  <h3 className="text-sm font-bold text-[#0F2329]">Workspace</h3>
                  <ul className="mt-3 space-y-2 text-xs text-[#4B5D60]">
                    <li>
                      <Link to="/overview" className="hover:text-[#0F2329]">
                        Overview
                      </Link>
                    </li>
                    <li>
                      <Link to="/payments" className="hover:text-[#0F2329]">
                        Payments
                      </Link>
                    </li>
                    <li>
                      <Link to="/cases" className="hover:text-[#0F2329]">
                        Cases
                      </Link>
                    </li>
                    <li>
                      <Link to="/attention" className="hover:text-[#0F2329]">
                        Needs Attention
                      </Link>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#0F2329]">Golden Path</h3>
                  <ul className="mt-3 space-y-2 text-xs text-[#4B5D60]">
                    <li>
                      <Link to="/payments/pay_demo_phone_01" className="hover:text-[#0F2329]">
                        Sample Payment (₹24,999)
                      </Link>
                    </li>
                    <li>
                      <Link to="/cases/case_demo_01" className="hover:text-[#0F2329]">
                        Open Demo Case
                      </Link>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection('chapter-record')}
                        className="hover:text-[#0F2329]"
                      >
                        Quick Note Rules
                      </button>
                    </li>
                    <li>
                      <button
                        type="button"
                        onClick={() => scrollToSection('chapter-match')}
                        className="hover:text-[#0F2329]"
                      >
                        Route A &amp; Route B
                      </button>
                    </li>
                  </ul>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#0F2329]">Transparency</h3>
                  <ul className="mt-3 space-y-2 text-xs text-[#4B5D60]">
                    <li>
                      <Link to="/privacy" className="hover:text-[#0F2329]">
                        Privacy &amp; Data
                      </Link>
                    </li>
                    <li>
                      <Link to="/privacy" className="hover:text-[#0F2329]">
                        What is Real vs Simulated
                      </Link>
                    </li>
                    <li>
                      <Link to="/privacy" className="hover:text-[#0F2329]">
                        Demo Reset
                      </Link>
                    </li>
                  </ul>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <BrandMark size={24} tone="light" />
                    <span className="text-sm font-bold tracking-[0.12em]">PRAMAN</span>
                  </div>
                  <p className="mt-3 text-xs leading-relaxed text-[#4B5D60]">
                    Every payment deserves a clear record. Local SQLite + ReportLab concept prototype.
                  </p>
                  <span className="mt-3 inline-block rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-[11px] font-semibold text-[#92400E]">
                    Demo mode — sample data
                  </span>
                </div>
              </div>

              <div className="mt-10 flex flex-col justify-between gap-3 border-t border-[#E1E6E6] pt-6 text-xs text-[#64748B] sm:flex-row sm:items-center">
                <span>
                  Independent concept prototype created as a portfolio project. Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.
                </span>
                <span className="shrink-0 font-medium text-[#0F2329]">Sample Mobile Store</span>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Slate-Style Expandable Feature Detail Dialog (mirrors step_113_shot_1_interactive_open_dialog) */}
      <AnimatePresence>
        {detailModal && (
          <motion.div
            key="landing-detail-modal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setDetailModal(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F2329]/55 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
          >
            <motion.div
              initial={{ opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="relative max-h-[92svh] w-full max-w-lg overflow-y-auto rounded-[30px] bg-white p-7 text-[#0F2329] shadow-mega sm:p-8"
            >
              <button
                type="button"
                onClick={() => setDetailModal(null)}
                aria-label="Close detail modal"
                className="absolute right-6 top-6 flex h-10 w-10 items-center justify-center rounded-full bg-[#EA580C] text-white transition hover:scale-105"
              >
                <X className="h-4 w-4" />
              </button>

              {detailModal === 'hub' && (
                <div>
                  <div className="text-xs font-semibold text-[#64748B]">Record &amp; Quick Notes</div>
                  <h3 className="mt-2 pr-10 text-2xl font-bold leading-tight">
                    How Praman suggests payments worth a quick note
                  </h3>
                  <p className="mt-4 text-sm leading-relaxed text-[#4B5D60]">
                    Praman never runs fraud detection or blocks payments. It checks five transparent rules: rolling 60-day 95th percentile (once 30 prior records exist), configured IST operating hours, repeated masked payers, repeated identical amounts, and manual merchant marks.
                  </p>
                  <Link
                    to="/payments"
                    onClick={() => setDetailModal(null)}
                    className="slate-pill-primary mt-6 px-5 py-2.5 text-xs"
                  >
                    Open Payments feed
                  </Link>
                </div>
              )}

              {detailModal === 'notice' && (
                <div>
                  <div className="text-xs font-semibold text-[#64748B]">Hold Notice Intake</div>
                  <h3 className="mt-2 pr-10 text-2xl font-bold leading-tight">
                    Local validation and honest extraction safeguards
                  </h3>
                  <p className="mt-4 text-sm leading-relaxed text-[#4B5D60]">
                    Notices are verified by file magic bytes, limited to 5 MB, and stored under UUID filenames outside static folders. Document text is isolated as untrusted data and never sent to external AI without explicit consent in Privacy &amp; Data.
                  </p>
                  <Link
                    to="/cases"
                    onClick={() => setDetailModal(null)}
                    className="slate-pill-primary mt-6 px-5 py-2.5 text-xs"
                  >
                    Go to Cases
                  </Link>
                </div>
              )}

              {detailModal === 'pack' && (
                <div>
                  <div className="text-xs font-semibold text-[#64748B]">Evidence Pack PDF</div>
                  <h3 className="mt-2 pr-10 text-2xl font-bold leading-tight">
                    What goes into every ReportLab evidence pack
                  </h3>
                  <ul className="mt-4 space-y-2 text-sm text-[#4B5D60]">
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                      Cover sheet, case reference, and non-legal-advice disclaimer
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                      Masked payment record, merchant notes, and timing tags
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                      Supporting filenames with full SHA-256 integrity hashes
                    </li>
                    <li className="flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4 text-[#16A36A]" />
                      Origin-labelled extracted fields, mismatches, and official timelines
                    </li>
                  </ul>
                  <Link
                    to="/cases/case_demo_01"
                    onClick={() => setDetailModal(null)}
                    className="slate-pill-primary mt-6 px-5 py-2.5 text-xs"
                  >
                    Preview in demo case
                  </Link>
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
