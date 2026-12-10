"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

export interface ToastData {
  id: number;
  message: string;
  tone?: "neutral" | "error";
  /** Shows an Undo button for `durationMs`. */
  onUndo?: () => Promise<void>;
  durationMs?: number;
}

/**
 * Bottom-of-screen message. With `onUndo`, it shows an Undo button and a
 * shrinking bar for the undo window; hovering pauses the countdown.
 */
export function Toast({
  toast,
  onDismiss,
  raised = false,
}: {
  toast: ToastData;
  onDismiss: () => void;
  /** Sit higher when the selection bar is on screen. */
  raised?: boolean;
}) {
  const duration = toast.durationMs ?? (toast.onUndo ? 10_000 : 4_000);
  const [remaining, setRemaining] = useState(duration);
  const [paused, setPaused] = useState(false);
  const [undoing, setUndoing] = useState(false);

  useEffect(() => {
    if (paused || undoing) return;
    const step = 100;
    const t = setInterval(() => setRemaining((r) => r - step), step);
    return () => clearInterval(t);
  }, [paused, undoing]);

  useEffect(() => {
    if (remaining <= 0) onDismiss();
  }, [remaining, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={clsx(
        "fixed left-1/2 z-40 w-[min(440px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg shadow-xl",
        "animate-[toast-in_180ms_ease-out]",
        raised ? "bottom-20" : "bottom-6",
        toast.tone === "error" ? "bg-refer text-white" : "bg-ink text-white",
      )}
    >
      <div className="flex items-center gap-3 px-4 py-3">
        <p className="flex-1">{toast.message}</p>
        {toast.onUndo && (
          <button
            type="button"
            disabled={undoing}
            onClick={async () => {
              setUndoing(true);
              try {
                await toast.onUndo!();
              } finally {
                onDismiss();
              }
            }}
            className="rounded-md px-2.5 py-1 font-semibold text-white underline-offset-2 ring-1 ring-white/30 hover:bg-white/10 disabled:opacity-60"
          >
            {undoing ? "Undoing…" : "Undo"}
          </button>
        )}
        <button type="button" onClick={onDismiss} aria-label="Dismiss" className="px-1 text-white/60 hover:text-white">
          ✕
        </button>
      </div>
      {toast.onUndo && (
        <div className="h-0.5 bg-white/15" aria-hidden>
          <div
            className="h-full bg-white/70 transition-[width] duration-100 ease-linear"
            style={{ width: `${Math.max(0, (remaining / duration) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}
