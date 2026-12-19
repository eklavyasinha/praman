import { useEffect, useRef, useState } from 'react';
import {
  animate,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'motion/react';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

/**
 * Smoothly counts from 0 (or previous value) to `value` using Motion's animate().
 * Renders final value immediately under `prefers-reduced-motion`.
 */
export function AnimatedCounter({
  value,
  duration = 0.65,
  className = '',
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState(prefersReduced ? value : 0);
  const prevRef = useRef(prefersReduced ? value : 0);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(value);
      prevRef.current = value;
      return;
    }

    const from = prevRef.current;
    prevRef.current = value;
    if (from === value) {
      setDisplay(value);
      return;
    }

    const controls = animate(from, value, {
      duration,
      ease: EASE_OUT_EXPO,
      onUpdate: (latest) => setDisplay(Math.round(latest)),
    });
    return () => controls.stop();
  }, [value, duration, prefersReduced]);

  return <span className={`tabular-nums ${className}`}>{display}</span>;
}

/**
 * Subtle cursor-responsive 3D perspective tilt + specular sheen on desktop pointers.
 * Gracefully flat on touch devices or when `prefers-reduced-motion: reduce` is set.
 */
export function TiltSurface({
  children,
  className = '',
  maxTilt = 4,
  sheen = true,
}: {
  children: React.ReactNode;
  className?: string;
  maxTilt?: number;
  sheen?: boolean;
}) {
  const prefersReduced = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const glowX = useMotionValue(50);
  const glowY = useMotionValue(50);
  const glowOpacity = useMotionValue(0);

  const springX = useSpring(rotateX, { stiffness: 260, damping: 24, mass: 0.6 });
  const springY = useSpring(rotateY, { stiffness: 260, damping: 24, mass: 0.6 });
  const sheenBg = useMotionTemplate`radial-gradient(280px circle at ${glowX}% ${glowY}%, rgba(255,255,255,0.22), rgba(255,255,255,0) 70%)`;

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (prefersReduced || !ref.current) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) return;
    const rect = ref.current.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    rotateX.set((0.5 - py) * maxTilt * 2);
    rotateY.set((px - 0.5) * maxTilt * 2);
    glowX.set(px * 100);
    glowY.set(py * 100);
    glowOpacity.set(1);
  };

  const handleLeave = () => {
    rotateX.set(0);
    rotateY.set(0);
    glowOpacity.set(0);
  };

  return (
    <div style={{ perspective: '1100px' }} className="relative">
      <motion.div
        ref={ref}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
        style={
          prefersReduced
            ? undefined
            : { rotateX: springX, rotateY: springY, transformStyle: 'preserve-3d' }
        }
        className={`relative will-change-transform ${className}`}
      >
        {children}
        {sheen && !prefersReduced && (
          <motion.div
            aria-hidden="true"
            style={{ background: sheenBg, opacity: glowOpacity }}
            transition={{ duration: 0.2 }}
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
          />
        )}
      </motion.div>
    </div>
  );
}

/**
 * Animated GPU-accelerated completion bar (scaleX transform, zero layout shift).
 */
export function ProgressBar({
  current,
  total,
  tone = 'cobalt',
  className = '',
  label,
}: {
  current: number;
  total: number;
  tone?: 'cobalt' | 'emerald' | 'pine';
  className?: string;
  label?: string;
}) {
  const prefersReduced = useReducedMotion();
  const ratio = total > 0 ? Math.max(0, Math.min(1, current / total)) : 0;
  const fillClass =
    tone === 'emerald'
      ? 'bg-[#16A36A]'
      : tone === 'pine'
        ? 'bg-[#0F2329]'
        : 'bg-[#1769FF]';

  return (
    <div
      className={`h-2 w-full overflow-hidden rounded-full bg-[#E7EBEB] ${className}`}
      role="progressbar"
      aria-valuenow={current}
      aria-valuemin={0}
      aria-valuemax={total}
      aria-label={label ?? `${current} of ${total} complete`}
    >
      <motion.div
        initial={prefersReduced ? { scaleX: ratio } : { scaleX: 0 }}
        animate={{ scaleX: ratio }}
        transition={{ duration: prefersReduced ? 0 : 0.65, ease: EASE_OUT_EXPO }}
        style={{ transformOrigin: 'left center' }}
        className={`h-full w-full rounded-full ${fillClass}`}
      />
    </div>
  );
}

/**
 * Coordinated entrance container for internal pages & section groups.
 */
export function PageTransition({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? { opacity: 1 } : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReduced ? { opacity: 1 } : { opacity: 0, y: -6 }}
      transition={{ duration: prefersReduced ? 0 : 0.22, ease: EASE_OUT_EXPO }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/**
 * Snappy staggered list/grid wrapper for dashboard cards and queues.
 */
export function StaggerGroup({
  children,
  className = '',
  delayChildren = 0.04,
  stagger = 0.045,
}: {
  children: React.ReactNode;
  className?: string;
  delayChildren?: number;
  stagger?: number;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? 'show' : 'hidden'}
      animate="show"
      variants={{
        hidden: {},
        show: {
          transition: {
            delayChildren: prefersReduced ? 0 : delayChildren,
            staggerChildren: prefersReduced ? 0 : stagger,
          },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: prefersReduced ? 0 : 12 },
        show: {
          opacity: 1,
          y: 0,
          transition: { duration: prefersReduced ? 0 : 0.36, ease: EASE_OUT_EXPO },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
