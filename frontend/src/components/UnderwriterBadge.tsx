"use client";

import { setUnderwriter, useUnderwriter } from "@/lib/underwriter";

export function UnderwriterBadge() {
  const name = useUnderwriter();
  return (
    <button
      type="button"
      onClick={() => {
        const next = window.prompt("Your name for the decision log", name);
        if (next !== null) setUnderwriter(next);
      }}
      className="flex items-center gap-2 rounded-md px-2 py-1 text-ink-2 hover:bg-canvas"
      title="Change the name recorded on decisions"
    >
      <span aria-hidden className="grid size-6 place-items-center rounded-full bg-line text-[11px] font-medium text-ink">
        {name
          .split(/\s+/)
          .map((p) => p[0])
          .join("")
          .slice(0, 2)
          .toUpperCase()}
      </span>
      {name}
    </button>
  );
}
