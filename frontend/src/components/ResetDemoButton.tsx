"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Toast, type ToastData } from "@/components/Toast";
import { resetDemo } from "@/lib/client-api";
import { setUnderwriterRole } from "@/lib/underwriter";

/**
 * Puts the demo back to its starting data, so the walkthrough can be run again.
 * Asks first: it deletes every decision, upload and conflict resolution.
 */
export function ResetDemoButton() {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [, startTransition] = useTransition();

  async function confirm() {
    setBusy(true);
    setError(null);
    try {
      const summary = await resetDemo();
      setUnderwriterRole("underwriter");
      dialogRef.current?.close();
      setToast({
        id: Date.now(),
        tone: "success",
        title: "Demo reset",
        description: `${summary.applications} applications and ${summary.documents} documents are back to their starting state.`,
      });
      startTransition(() => {
        router.push("/");
        router.refresh();
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset the demo");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
        className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line-strong px-3 text-[13px] font-semibold text-ink-2 hover:bg-canvas hover:text-ink"
      >
        <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 8a5.5 5.5 0 1 0 1.6-3.9" />
          <path d="M2.5 2.5v3h3" />
        </svg>
        Reset demo
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="reset-title"
        className="m-auto w-[min(440px,calc(100vw-2rem))] rounded-xl border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-navy/40"
      >
        <div className="p-5">
          <h2 id="reset-title" className="text-[18px] font-black">
            Reset the demo?
          </h2>
          <p className="mt-2 text-ink-2">
            This puts back the 40 sample applications and their documents, and deletes every decision, upload and conflict
            resolution made since. Your role goes back to underwriter.
          </p>
          {error && (
            <p role="alert" className="mt-3 rounded-md border border-error-line bg-error-soft px-3 py-2 text-[13px] text-error">
              {error}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-canvas px-5 py-3">
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="h-9 rounded-md border border-line-strong bg-surface px-3.5 font-medium hover:bg-canvas"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm()}
            className="h-9 rounded-md bg-ink px-4 font-semibold text-white hover:bg-ink/90 disabled:opacity-60"
          >
            {busy ? "Resetting…" : "Reset demo"}
          </button>
        </div>
      </dialog>

      {toast && <Toast key={toast.id} toast={toast} onDismiss={() => setToast(null)} />}
    </>
  );
}
