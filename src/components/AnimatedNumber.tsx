import { useEffect, useRef } from 'react';
import { num } from '../lib/format';

interface Props {
  value: number;
  /** Only animate when the number is genuinely new to the user. */
  animate: boolean;
  className?: string;
}

const DURATION = 1000;

/**
 * Writes straight to the DOM: a count-up must never cost a React render per
 * frame. No-op when the user prefers reduced motion.
 */
export function AnimatedNumber({ value, animate, className }: Props) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const reduced =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (!animate || reduced) {
      node.textContent = num(value);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const from = 0;

    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / DURATION);
      const eased = 1 - Math.pow(1 - p, 3);
      node.textContent = num(Math.round(from + (value - from) * eased));
      if (p < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, animate]);

  return (
    <span ref={ref} className={className} aria-hidden="true">
      {num(value)}
    </span>
  );
}
