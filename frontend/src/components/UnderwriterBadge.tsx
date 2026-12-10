"use client";

import Image from "next/image";
import { setUnderwriter, useUnderwriter } from "@/lib/underwriter";

/**
 * The signed-in underwriter. There are no user photos in this practice
 * project, so the Doberman shield stands in for the profile picture: on
 * white, padded so the circle never crops the mark.
 */
export function UnderwriterBadge() {
  const name = useUnderwriter();
  return (
    <button
      type="button"
      onClick={() => {
        const next = window.prompt("Your name for the decision log", name);
        if (next !== null) setUnderwriter(next);
      }}
      className="flex items-center gap-2.5 rounded-full py-1 pr-3 pl-1 text-ink-2 hover:bg-canvas"
      title="Change the name recorded on decisions"
    >
      <span className="grid size-9 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-1 ring-line-strong">
        <Image src="/brand/doberman-mark.png" alt="" width={28} height={28} unoptimized className="size-[28px]" />
      </span>
      <span className="font-bold text-ink">{name}</span>
    </button>
  );
}
