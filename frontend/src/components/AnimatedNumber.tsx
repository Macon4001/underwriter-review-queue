"use client";

import { useEffect, useRef, useState } from "react";

/** Tweens between values so a what-if change is visible, not just a swapped digit. */
export function AnimatedNumber({
  value,
  format = (n) => String(Math.round(n)),
  duration = 450,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const start = performance.now();
    const initial = from.current;
    if (initial === value) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const step = (now: number) => {
      const t = reduce ? 1 : Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = initial + (value - initial) * eased;
      from.current = next;
      setShown(next);
      if (t < 1) frame.current = requestAnimationFrame(step);
    };
    frame.current = requestAnimationFrame(step);
    return () => {
      if (frame.current) cancelAnimationFrame(frame.current);
    };
  }, [value, duration]);

  return <span className="tabular-nums">{format(shown)}</span>;
}
