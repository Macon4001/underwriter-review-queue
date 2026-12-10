import { Suspense } from "react";
import { getQueue } from "@/lib/api";
import { QueueTable } from "@/components/queue/QueueTable";
import { QueueSkeleton } from "@/components/queue/QueueSkeleton";

export default function QueuePage() {
  return (
    <>
      <div className="mb-5">
        <h1 className="text-[28px] leading-tight font-black text-ink">Review queue</h1>
        <p className="mt-1 text-[14px] text-ink-2">
          Cyber insurance applications from UK startups, with what needs your judgement first.
        </p>
      </div>
      <Suspense fallback={<QueueSkeleton />}>
        <QueueData />
      </Suspense>
    </>
  );
}

async function QueueData() {
  const items = await getQueue();
  return <QueueTable items={items} />;
}
