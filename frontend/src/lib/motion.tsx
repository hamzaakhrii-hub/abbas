// Lightweight motion primitives (scroll reveal, counters, staggering) that honour prefers-reduced-motion.
import { useEffect, useRef, useState, type CSSProperties, type ElementType, type ReactNode } from 'react';

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener?.('change', on);
    return () => mq.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

export function useInView<T extends Element>(opts: { once?: boolean; margin?: string } = {}) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!('IntersectionObserver' in window)) { setInView(true); return; }
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setInView(true); if (opts.once !== false) io.disconnect(); }
      else if (opts.once === false) setInView(false);
    }, { rootMargin: opts.margin ?? '0px 0px -8% 0px', threshold: 0.12 });
    io.observe(el);
    return () => io.disconnect();
  }, [opts.once, opts.margin]);
  return [ref, inView] as const;
}

/** Fades/slides children in when scrolled into view. `delay` in ms enables staggering. */
export function Reveal({ children, delay = 0, className = '', variant = 'up', as: Tag = 'div' }:
  { children: ReactNode; delay?: number; className?: string; variant?: 'up' | 'left' | 'scale'; as?: ElementType }) {
  const [ref, inView] = useInView<HTMLDivElement>();
  const v = variant === 'left' ? 'reveal-left' : variant === 'scale' ? 'reveal-scale' : '';
  return <Tag ref={ref} className={`reveal ${v} ${inView ? 'in' : ''} ${className}`} style={{ '--delay': `${delay}ms` } as CSSProperties}>{children}</Tag>;
}

