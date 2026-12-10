import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-lg border border-line bg-surface p-6 text-center">
      <p className="font-semibold">Case not found</p>
      <p className="mt-1 text-ink-2">It may have been removed, or the link is wrong.</p>
      <Link href="/" className="mt-4 inline-block font-medium underline underline-offset-2">
        Back to the queue
      </Link>
    </div>
  );
}
