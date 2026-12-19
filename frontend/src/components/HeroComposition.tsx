import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileCheck2,
  FileText,
  ReceiptIndianRupee,
  Shield,
} from 'lucide-react';
import { EASE_OUT_EXPO } from './MotionPrimitives';

gsap.registerPlugin(ScrollTrigger);

interface HeroSlide {
  id: 'record' | 'notice' | 'pack';
  pillLabel: string;
  stageTag: string;
  accentBg: string;
  accentText: string;
  upiRef: string;
  amount: string;
  statusLabel: string;
  statusTone: string;
  docTitle: string;
  docMeta: string;
  checklist: string;
}

const SLIDES: HeroSlide[] = [
  {
    id: 'record',
    pillLabel: 'payment + quick note',
    stageTag: '01 · Record',
    accentBg: 'bg-[#FEF9E3]',
    accentText: 'text-[#7A5908]',
    upiRef: 'UPI20261217904521',
    amount: '₹24,999',
    statusLabel: 'Worth a quick note',
    statusTone: 'border-[#E5C13B] bg-[#FEF9E3] text-[#7A5908]',
    docTitle: 'NovaPhone 5G · Retail Bill',
    docMeta: 'SMS-INV-2026-1042 · Added later (>24h)',
    checklist: 'Phone tag + bill linked',
  },
  {
    id: 'notice',
    pillLabel: 'hold notice + match',
    stageTag: '02 · Match',
    accentBg: 'bg-[#EEF4FF]',
    accentText: 'text-[#1769FF]',
    upiRef: 'DEMO-NCRP-2026-0419',
    amount: '₹24,999',
    statusLabel: 'Route A · Confirmed',
    statusTone: 'border-[#C7DBFF] bg-[#EEF4FF] text-[#1769FF]',
    docTitle: 'MHA / I4C NCRP-CFCFRMS SOP',
    docMeta: '7d bank submission · 15d IO review',
    checklist: 'Exact UPI reference match',
  },
  {
    id: 'pack',
    pillLabel: 'evidence pack PDF',
    stageTag: '03 · Prepare',
    accentBg: 'bg-[#ECFDF5]',
    accentText: 'text-[#157850]',
    upiRef: 'praman-evidence-pack.pdf',
    amount: '4 / 6 items',
    statusLabel: 'Ready for review',
    statusTone: 'border-[#A7F3D0] bg-[#ECFDF5] text-[#157850]',
    docTitle: 'ReportLab Evidence Pack',
    docMeta: 'SHA-256 hashes + origin labels',
    checklist: 'Source-backed dates included',
  },
];

const AUTO_ADVANCE_MS = 6000;

/**
 * Interactive 3-panel 3D hero stage powered by GSAP + ScrollTrigger + Motion:
 * - Entrance choreography + subtle scroll-linked parallax separation across wings
 * - Cursor-responsive 3D tilt (desktop pointers only, smooth quickTo springs)
 * - Auto-progressing story indicator bar that pauses on hover/focus
 * - Full gsap.matchMedia() cleanup and prefers-reduced-motion support
 */
export default function HeroComposition() {
  const stageRef = useRef<HTMLDivElement>(null);
  const centerRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLButtonElement>(null);
  const rightRef = useRef<HTMLButtonElement>(null);
  const [activeIndex, setActiveIndex] = useState(1);
  const [showOriginTags, setShowOriginTags] = useState(true);
  const [paused, setPaused] = useState(false);
  const prefersReduced = useReducedMotion();

  // Auto-advance top story bar like Slate's hero showcase
  useEffect(() => {
    if (prefersReduced || paused) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % SLIDES.length);
    }, AUTO_ADVANCE_MS);
    return () => window.clearInterval(id);
  }, [prefersReduced, paused]);

  useEffect(() => {
    const scope = stageRef.current;
    if (!scope || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mm = gsap.matchMedia();

    mm.add(
      {
        desktop: '(min-width: 1024px) and (prefers-reduced-motion: no-preference)',
        compact: '(max-width: 1023px) and (prefers-reduced-motion: no-preference)',
        reduceMotion: '(prefers-reduced-motion: reduce)',
      },
      (context) => {
        const { desktop, reduceMotion } = context.conditions ?? {};
        if (reduceMotion) {
          gsap.set(['.hero-wing-left', '.hero-center-card', '.hero-wing-right', '.hero-command-bar'], {
            clearProps: 'opacity,transform',
          });
          return;
        }

        const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

        tl.fromTo(
          '.hero-center-card',
          { opacity: 0, y: 28, scale: 0.95 },
          { opacity: 1, y: 0, scale: 1, duration: 0.85, clearProps: 'transform' }
        )
          .fromTo(
            '.hero-wing-left',
            { opacity: 0, x: desktop ? -42 : -12, y: 24, rotateY: desktop ? 18 : 0 },
            { opacity: 1, x: 0, y: 0, rotateY: desktop ? 11 : 0, duration: 0.82 },
            0.16
          )
          .fromTo(
            '.hero-wing-right',
            { opacity: 0, x: desktop ? 42 : 12, y: 24, rotateY: desktop ? -18 : 0 },
            { opacity: 1, x: 0, y: 0, rotateY: desktop ? -11 : 0, duration: 0.82 },
            0.22
          )
          .fromTo(
            '.hero-command-bar',
            { opacity: 0, y: 20, scale: 0.96 },
            { opacity: 1, y: 0, scale: 1, duration: 0.65, clearProps: 'transform' },
            0.38
          );

        // Scroll-linked parallax separation as user scrolls past the hero
        if (desktop) {
          gsap.to('.hero-wing-left', {
            y: -48,
            x: -18,
            rotateZ: -1.6,
            scrollTrigger: {
              trigger: scope,
              start: 'top 35%',
              end: 'bottom top',
              scrub: 0.9,
            },
          });
          gsap.to('.hero-wing-right', {
            y: -36,
            x: 18,
            rotateZ: 1.6,
            scrollTrigger: {
              trigger: scope,
              start: 'top 35%',
              end: 'bottom top',
              scrub: 0.9,
            },
          });
          gsap.to('.hero-command-bar', {
            y: 18,
            scrollTrigger: {
              trigger: scope,
              start: 'top 35%',
              end: 'bottom top',
              scrub: 0.8,
            },
          });
        }
      },
      scope
    );

    return () => {
      mm.revert();
    };
  }, []);

  // Subtle cursor-responsive 3D tilt across hero cards on desktop pointers
  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !stageRef.current) return;
    if (typeof window === 'undefined' || window.matchMedia?.('(pointer: coarse)').matches) return;
    if (window.innerWidth < 1024) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;

    if (centerRef.current) {
      gsap.to(centerRef.current, {
        rotateY: nx * 5.5,
        rotateX: -ny * 4.5,
        duration: 0.45,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }
    if (leftRef.current) {
      gsap.to(leftRef.current, {
        rotateY: 11 + nx * 4,
        rotateX: -ny * 3,
        duration: 0.55,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }
    if (rightRef.current) {
      gsap.to(rightRef.current, {
        rotateY: -11 + nx * 4,
        rotateX: -ny * 3,
        duration: 0.55,
        ease: 'power2.out',
        overwrite: 'auto',
      });
    }
  };

  const handleStageMouseLeave = () => {
    setPaused(false);
    if (prefersReduced) return;
    if (centerRef.current) {
      gsap.to(centerRef.current, { rotateY: 0, rotateX: 0, duration: 0.55, ease: 'power3.out', overwrite: 'auto' });
    }
    if (leftRef.current) {
      gsap.to(leftRef.current, { rotateY: 11, rotateX: 0, duration: 0.55, ease: 'power3.out', overwrite: 'auto' });
    }
    if (rightRef.current) {
      gsap.to(rightRef.current, { rotateY: -11, rotateX: 0, duration: 0.55, ease: 'power3.out', overwrite: 'auto' });
    }
  };

  const current = SLIDES[activeIndex];
  const prevSlide = SLIDES[(activeIndex + SLIDES.length - 1) % SLIDES.length];
  const nextSlide = SLIDES[(activeIndex + 1) % SLIDES.length];

  const cycle = (dir: -1 | 1) => {
    setActiveIndex((prev) => (prev + dir + SLIDES.length) % SLIDES.length);
  };

  return (
    <div
      ref={stageRef}
      onMouseEnter={() => setPaused(true)}
      onMouseMove={handleStageMouseMove}
      onMouseLeave={handleStageMouseLeave}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      className="hero-3d-stage relative mx-auto mt-7 w-full max-w-[1140px] pb-4 select-none md:mt-8"
      aria-label="Interactive three-panel product showcase illustrating UPI payments, hold notices, and Evidence Pack PDF assembly"
    >
      {/* Subtle atmospheric halo behind the 3-card stage */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-12 top-6 -z-10 h-[310px] rounded-full opacity-70 blur-3xl"
        style={{
          background:
            'radial-gradient(ellipse at 25% 50%, rgba(244, 207, 71, 0.22), transparent 60%), radial-gradient(ellipse at 52% 45%, rgba(23, 105, 255, 0.16), transparent 65%), radial-gradient(ellipse at 78% 55%, rgba(22, 163, 106, 0.18), transparent 60%)',
        }}
      />

      <div className="relative flex items-center justify-center gap-4 px-2 sm:gap-6 lg:px-0">
        {/* Left Wing Card (Desktop lg+) */}
        <button
          ref={leftRef}
          type="button"
          onClick={() => cycle(-1)}
          aria-label={`Focus ${prevSlide.stageTag}`}
          className="hero-wing-left hero-card-3d hidden w-[264px] shrink-0 cursor-pointer rounded-[26px] border border-[#E1E6E6] bg-white p-5 text-left shadow-paper transition-shadow duration-200 hover:shadow-mega lg:block"
          style={{ transform: 'perspective(1200px) rotateY(11deg) translateZ(-20px)' }}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#5A6D72]">
            <span>{prevSlide.stageTag}</span>
            <ReceiptIndianRupee className="h-4 w-4 text-[#0F2329]" />
          </div>
          <div className="mt-4 rounded-2xl bg-[#F3F5F5] p-3.5">
            <div className="font-mono text-[11px] text-[#4B5D60]">{prevSlide.upiRef}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#0F2329]">
              {prevSlide.amount}
            </div>
            <span
              className={`mt-2 inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${prevSlide.statusTone}`}
            >
              {prevSlide.statusLabel}
            </span>
          </div>
          <div className="mt-4 text-xs font-semibold text-[#0F2329]">{prevSlide.docTitle}</div>
          <div className="mt-0.5 text-[11px] text-[#5A6D72]">{prevSlide.docMeta}</div>
        </button>

        {/* Elevated Centerpiece Card (All viewports) */}
        <div
          ref={centerRef}
          className="hero-center-card group-fade-layer relative z-10 w-full max-w-[436px] shrink-0 overflow-hidden rounded-[30px] border border-[#1E3B43] bg-[#0F2329] p-5 text-white shadow-float will-change-transform sm:p-5"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Auto-progressing segmented story bars */}
          <div className="grid grid-cols-3 gap-1.5">
            {SLIDES.map((s, idx) => {
              const isCurrent = idx === activeIndex;
              const isPast = idx < activeIndex;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Select ${s.stageTag}`}
                  onClick={() => setActiveIndex(idx)}
                  className="group py-1 text-left"
                >
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/18">
                    {isCurrent && !prefersReduced && !paused ? (
                      <motion.div
                        key={`${s.id}-${activeIndex}`}
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: AUTO_ADVANCE_MS / 1000, ease: 'linear' }}
                        style={{ transformOrigin: 'left center' }}
                        className="h-full w-full rounded-full bg-[#22C55E]"
                      />
                    ) : (
                      <div
                        className={`h-full w-full rounded-full transition-colors ${
                          isCurrent || isPast ? 'bg-[#22C55E]' : 'bg-transparent group-hover:bg-white/30'
                        }`}
                      />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={current.id}
              initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 12, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -10, scale: 0.985 }}
              transition={{ duration: prefersReduced ? 0 : 0.26, ease: EASE_OUT_EXPO }}
              className="mt-4 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200">
                  {current.stageTag}
                </span>
                <span className="rounded-full bg-[#1769FF] px-2.5 py-0.5 text-[11px] font-semibold text-white shadow-cobalt">
                  Sample Mobile Store
                </span>
              </div>

              <div className="relative rounded-2xl border border-white/12 bg-[#163038] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] text-slate-300">Primary record</div>
                    <div className="mt-0.5 truncate font-mono text-xs font-medium text-white">
                      {current.upiRef}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-xl font-bold tabular-nums text-white">
                      {current.amount}
                    </div>
                    {showOriginTags && (
                      <span className="mt-1 inline-block whitespace-nowrap rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-[#86EFAC]">
                        {current.statusLabel}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Crisp physical paper card with folded corner */}
              <div className="paper-fold relative rounded-2xl bg-white p-4 text-[#0F2329] shadow-paper">
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {current.id === 'record' ? (
                    <FileText className="h-4 w-4 text-[#9A6700]" />
                  ) : current.id === 'notice' ? (
                    <Shield className="h-4 w-4 text-[#1769FF]" />
                  ) : (
                    <FileCheck2 className="h-4 w-4 text-[#16A36A]" />
                  )}
                  <span>{current.docTitle}</span>
                </div>
                <p className="mt-1.5 font-mono text-[11px] text-[#4B5D60]">{current.docMeta}</p>
                <div className="mt-3 flex items-center justify-between border-t border-[#E1E6E6] pt-2.5 text-[11px]">
                  <span className="flex items-center gap-1.5 font-semibold text-[#0F2329]">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#16A36A]" />
                    {current.checklist}
                  </span>
                  {showOriginTags && (
                    <span className="whitespace-nowrap rounded-full bg-[#F3F5F5] px-2.5 py-0.5 text-[11px] font-medium text-[#4B5D60]">
                      Verified field
                    </span>
                  )}
                </div>
              </div>

              <div className="pb-5 text-center font-mono text-[11px] text-slate-300">
                Demo mode — fictional sample data only
              </div>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Right Wing Card (Desktop lg+) */}
        <button
          ref={rightRef}
          type="button"
          onClick={() => cycle(1)}
          aria-label={`Focus ${nextSlide.stageTag}`}
          className="hero-wing-right hero-card-3d hidden w-[264px] shrink-0 cursor-pointer rounded-[26px] border border-[#E1E6E6] bg-white p-5 text-left shadow-paper transition-shadow duration-200 hover:shadow-mega lg:block"
          style={{ transform: 'perspective(1200px) rotateY(-11deg) translateZ(-20px)' }}
        >
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#5A6D72]">
            <span>{nextSlide.stageTag}</span>
            <FileCheck2 className="h-4 w-4 text-[#16A36A]" />
          </div>
          <div className="mt-4 rounded-2xl bg-[#F3F5F5] p-3.5">
            <div className="font-mono text-[11px] text-[#4B5D60]">{nextSlide.upiRef}</div>
            <div className="mt-1 text-xl font-bold tabular-nums text-[#0F2329]">
              {nextSlide.amount}
            </div>
            <span
              className={`mt-2 inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${nextSlide.statusTone}`}
            >
              {nextSlide.statusLabel}
            </span>
          </div>
          <div className="mt-4 text-xs font-semibold text-[#0F2329]">{nextSlide.docTitle}</div>
          <div className="mt-0.5 text-[11px] text-[#5A6D72]">{nextSlide.docMeta}</div>
        </button>

        {/* Left / Right Circular Carousel Controls on Desktop lg+ */}
        <button
          type="button"
          onClick={() => cycle(-1)}
          aria-label="Previous hero stage"
          className="hidden h-10 w-10 items-center justify-center rounded-full border border-[#E1E6E6] bg-white text-[#0F2329] shadow-soft transition hover:scale-105 hover:border-[#0F2329] lg:absolute lg:left-2 lg:top-1/2 lg:flex lg:-translate-y-1/2"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => cycle(1)}
          aria-label="Next hero stage"
          className="hidden h-10 w-10 items-center justify-center rounded-full border border-[#E1E6E6] bg-white text-[#0F2329] shadow-soft transition hover:scale-105 hover:border-[#0F2329] lg:absolute lg:right-2 lg:top-1/2 lg:flex lg:-translate-y-1/2"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Overlapping Floating White Pill Command Bar */}
      <div className="hero-command-bar group-fade-layer relative z-20 mx-auto -mt-7 flex w-fit max-w-[96%] flex-wrap items-center justify-center gap-2 rounded-full border border-[#E1E6E6] bg-white/95 px-3.5 py-2 shadow-mega backdrop-blur-md sm:gap-3 sm:px-5 sm:py-2.5">
        <div className="flex items-center gap-1.5 whitespace-nowrap text-[11px] sm:gap-2 sm:text-sm">
          <span className="font-bold text-[#0F2329]">Organise</span>
          <span className="text-[#4B5D60]">{current.pillLabel}</span>
        </div>

        <div className="flex items-center gap-1.5 rounded-full bg-[#F3F5F5] p-1">
          {SLIDES.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`Show ${s.pillLabel}`}
              aria-pressed={idx === activeIndex}
              className={`h-5 w-5 rounded-full transition duration-200 hover:scale-110 ${
                idx === activeIndex
                  ? s.id === 'record'
                    ? 'bg-[#F4CF47] ring-2 ring-[#0F2329]/20'
                    : s.id === 'notice'
                      ? 'bg-[#1769FF] ring-2 ring-[#1769FF]/30'
                      : 'bg-[#16A36A] ring-2 ring-[#16A36A]/30'
                  : 'bg-[#CBD5D5] hover:bg-[#94A3B8]'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => setShowOriginTags((v) => !v)}
          aria-pressed={showOriginTags}
          className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold transition ${
            showOriginTags
              ? 'bg-[#0F2329] text-white'
              : 'bg-[#F3F5F5] text-[#4B5D60] hover:text-[#0F2329]'
          }`}
        >
          Labels {showOriginTags ? 'On' : 'Off'}
        </button>
      </div>
    </div>
  );
}
