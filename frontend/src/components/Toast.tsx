"use client";

import clsx from "clsx";
import { useEffect, useState } from "react";

export type ToastTone = "success" | "info" | "warning" | "error";

export interface ToastData {
  id: number;
  tone: ToastTone;
  title: string;
  /** Secondary line: what happened in detail, or what to do next. */
  description?: string;
  /** Shows an Undo button for the toast's duration. */
  onUndo?: () => Promise<void>;
  durationMs?: number;
}

/**
 * White surface; the tone shows in the border, the thick left edge, the icon
 * and the title. Colour is never the only
 * signal: each tone also has its own icon and a title that says what happened.
 */
const TONE: Record<
  ToastTone,
  { box: string; title: string; icon: string; iconBox: string; bar: string; button: string; label: string }
> = {
  success: {
    box: "border-success-line border-l-success",
    title: "text-success",
    icon: "✓",
    iconBox: "bg-success text-white",
    bar: "bg-success",
    button: "text-success border-success-line hover:bg-success/10",
    label: "Success",
  },
  info: {
    box: "border-info-line border-l-info",
    title: "text-info",
    icon: "i",
    iconBox: "bg-info text-white font-serif italic",
    bar: "bg-info",
    button: "text-info border-info-line hover:bg-info/10",
    label: "Information",
  },
  warning: {
    box: "border-warning-line border-l-warning",
    title: "text-warning",
    icon: "!",
    iconBox: "bg-warning text-white",
    bar: "bg-warning",
    button: "text-warning border-warning-line hover:bg-warning/10",
    label: "Warning",
  },
  error: {
    box: "border-error-line border-l-error",
    title: "text-error",
    icon: "✕",
    iconBox: "bg-error text-white",
    bar: "bg-error",
    button: "text-error border-error-line hover:bg-error/10",
    label: "Error",
  },
};

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 5_000,
  info: 5_000,
  warning: 8_000,
  error: 10_000,
};

/**
 * Bottom-of-screen message. With `onUndo` it shows an Undo button for 10
 * seconds; a thin bar shows the time left. Hovering pauses the countdown.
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
  const tone = TONE[toast.tone];
  const duration = toast.durationMs ?? (toast.onUndo ? 10_000 : DEFAULT_DURATION[toast.tone]);
  const [remaining, setRemaining] = useState(duration);
  const [paused, setPaused] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const urgent = toast.tone === "error" || toast.tone === "warning";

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
      role={urgent ? "alert" : "status"}
      aria-live={urgent ? "assertive" : "polite"}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      className={clsx(
        "fixed left-1/2 z-40 w-[min(460px,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-lg border border-l-4 bg-surface shadow-[0_10px_30px_rgba(9,31,69,0.14)]",
        "animate-[toast-in_180ms_ease-out]",
        raised ? "bottom-20" : "bottom-6",
        tone.box,
      )}
    >
      <div className="flex items-start gap-3 px-4 py-3">
        <span
          aria-hidden
          className={clsx("mt-px grid size-5 shrink-0 place-items-center rounded-full text-[11px] font-bold", tone.iconBox)}
        >
          {tone.icon}
        </span>
        <div className="min-w-0 flex-1">
          <p className={clsx("font-bold", tone.title)}>
            <span className="sr-only">{tone.label}: </span>
            {toast.title}
          </p>
          {toast.description && <p className="mt-0.5 text-[12px] leading-[18px] text-ink-2">{toast.description}</p>}
        </div>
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
            className={clsx(
              "shrink-0 rounded-md border bg-surface px-2.5 py-1 font-bold disabled:opacity-60",
              tone.button,
            )}
          >
            {undoing ? "Undoing…" : "Undo"}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="-mr-1 shrink-0 rounded px-1 text-ink-3 hover:bg-mist hover:text-ink"
        >
          ✕
        </button>
      </div>
      <div className="h-[3px] bg-mist" aria-hidden>
        <div
          className={clsx("h-full opacity-60 transition-[width] duration-100 ease-linear", tone.bar)}
          style={{ width: `${Math.max(0, (remaining / duration) * 100)}%` }}
        />
      </div>
    </div>
  );
}
