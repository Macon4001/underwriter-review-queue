import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ApiError, getCase, getComparables } from "@/lib/api";
import { CaseView } from "@/components/case/CaseView";
import { CaseSkeleton } from "@/components/case/CaseSkeleton";

export default function CasePage(props: PageProps<"/cases/[id]">) {
  return (
    <Suspense fallback={<CaseSkeleton />}>
      <CaseData params={props.params} />
    </Suspense>
  );
}

async function CaseData({ params }: { params: PageProps<"/cases/[id]">["params"] }) {
  const { id } = await params;
  const [detail, comparables] = await Promise.all([
    getCase(id).catch((err) => {
      if (err instanceof ApiError && (err.status === 404 || err.status === 400)) notFound();
      throw err;
    }),
    // Price context is a "should have": the case still renders if it fails.
    getComparables(id).catch(() => null),
  ]);
  // Facts can change (a resolved conflict takes the document's value): remount so the what-if starts from them.
  const factsKey = [detail.id, detail.mfa, detail.backupsTested, detail.certified, detail.coverLimit, detail.excess, detail.score].join(":");
  return <CaseView key={factsKey} detail={detail} comparables={comparables} />;
}
