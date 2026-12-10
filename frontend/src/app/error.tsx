"use client";

import { useEffect } from "react";

export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto mt-16 max-w-md rounded-lg border border-line bg-surface p-6 text-center">
      <p className="font-semibold">This page could not load</p>
      <p className="mt-1 text-ink-2">
        The review API did not answer. Check that the backend is running (<code className="font-mono text-[12px]">npm run dev</code> from
        the project root) and that Postgres is up.
      </p>
      <button type="button" onClick={() => retry()} className="mt-4 h-8 rounded-md bg-ink px-3 font-medium text-white">
        Try again
      </button>
    </div>
  );
}
