import { Suspense } from "react";
import { getQueue } from "@/lib/api";
import { QueueTable } from "@/components/queue/QueueTable";
import { QueueSkeleton } from "@/components/queue/QueueSkeleton";

export default function QueuePage() {
  return (
    <Suspense fallback={<QueueSkeleton />}>
      <QueueData />
    </Suspense>
  );
}

async function QueueData() {
  const items = await getQueue();
  return <QueueTable items={items} />;
}
