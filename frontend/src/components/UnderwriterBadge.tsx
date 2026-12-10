"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { UNDERWRITER_ROLES } from "@uwq/shared";
import { ROLE_LABEL, setUnderwriter, setUnderwriterRole, useUnderwriter, useUnderwriterRole } from "@/lib/underwriter";

/**
 * The signed-in underwriter, with a menu to change the name on the decision
 * log and switch role (demo only: there is no auth). The Doberman shield
 * stands in for a profile picture.
 */
export function UnderwriterBadge() {
  const name = useUnderwriter();
  const role = useUnderwriterRole();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-left hover:bg-canvas"
      >
        <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-1 ring-line-strong">
          <Image src="/brand/doberman-mark.png" alt="" width={28} height={28} unoptimized className="size-[28px]" />
        </span>
        <span className="leading-tight">
          <span className="block font-bold text-ink">{name}</span>
          <span className="block text-[11px] text-ink-3">{ROLE_LABEL[role]}</span>
        </span>
        <span aria-hidden className="text-[10px] text-ink-3">
          ▾
        </span>
      </button>

      {open && (
        <div role="dialog" aria-label="Your profile" className="absolute right-0 z-30 mt-2 w-72 rounded-lg border border-line bg-surface p-4 shadow-lg">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const value = new FormData(e.currentTarget).get("name");
              setUnderwriter(String(value ?? ""));
            }}
          >
            <label className="block text-[11px] font-semibold tracking-wide text-ink-3 uppercase" htmlFor="uw-name">
              Name on the decision log
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="uw-name"
                name="name"
                defaultValue={name}
                key={name}
                className="h-8 min-w-0 flex-1 rounded-md border border-line-strong px-2 focus:border-ink focus:outline-none"
              />
              <button type="submit" className="h-8 rounded-md border border-line-strong px-3 font-semibold text-ink hover:bg-canvas">
                Save
              </button>
            </div>
          </form>

          <fieldset className="mt-4">
            <legend className="text-[11px] font-semibold tracking-wide text-ink-3 uppercase">Role</legend>
            <div className="mt-1 grid grid-cols-2 gap-1 rounded-md bg-canvas p-1">
              {UNDERWRITER_ROLES.map((r) => (
                <label
                  key={r}
                  className={`cursor-pointer rounded px-2 py-1.5 text-center text-[12px] font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ink ${role === r ? "bg-surface text-ink shadow-sm ring-1 ring-line" : "text-ink-2 hover:text-ink"}`}
                >
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setUnderwriterRole(r)} className="sr-only" />
                  {r === "senior" ? "Senior" : "Underwriter"}
                </label>
              ))}
            </div>
            <p className="mt-2 text-[11px] text-ink-3">Only senior underwriters can decide referred cases. Demo switch: there is no sign-in.</p>
          </fieldset>
        </div>
      )}
    </div>
  );
}
