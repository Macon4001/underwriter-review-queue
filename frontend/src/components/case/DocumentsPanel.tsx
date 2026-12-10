"use client";

import clsx from "clsx";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  DOCUMENT_KINDS,
  FIELD_LABELS,
  type CaseDetail,
  type DocumentKind,
  type DocumentView,
  type ExtractableField,
  type ExtractionStatus,
} from "@uwq/shared";
import { retryExtraction, uploadDocument } from "@/lib/client-api";
import { formatDateTime, formatGbp, formatInt } from "@/lib/format";

const KIND_LABEL: Record<DocumentKind, string> = {
  proposal: "Proposal form",
  questionnaire: "Security questionnaire",
};

const STATUS: Record<ExtractionStatus, { label: string; className: string }> = {
  pending: { label: "Extracting…", className: "text-ink-2 bg-canvas ring-line" },
  done: { label: "Extracted", className: "text-ink-2 bg-canvas ring-line" },
  needs_review: { label: "Needs review", className: "text-high bg-high-soft ring-high/25" },
  failed: { label: "Extraction failed", className: "text-refer bg-refer-soft ring-refer/25" },
};

function displayValue(field: ExtractableField, v: unknown): string {
  if (typeof v === "boolean") {
    if (field === "certified") return v ? "Certified" : "Not certified";
    return v ? "Yes" : "No";
  }
  if (typeof v === "number") {
    return ["revenueGbp", "coverLimit", "excess"].includes(field) ? formatGbp(v) : formatInt(v);
  }
  return String(v);
}

export function DocumentsPanel({ detail }: { detail: CaseDetail }) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const anyPending = detail.documents.some((d) => d.extractionStatus === "pending");

  // Poll while an extraction is running, then stop.
  useEffect(() => {
    if (!anyPending) return;
    const t = setInterval(() => startTransition(() => router.refresh()), 1500);
    return () => clearInterval(t);
  }, [anyPending, router]);

  const missing = detail.missingDocuments;

  return (
    <div className="space-y-3">
      {missing.length > 0 && (
        <div className="rounded-md border border-dashed border-line-strong px-3 py-2.5">
          <p className="font-medium">
            Missing: {missing.map((k) => KIND_LABEL[k].toLowerCase()).join(" and ")}
          </p>
          <p className="text-[12px] text-ink-2">This case cannot be auto-approved until every document is in.</p>
        </div>
      )}

      {detail.documents.length === 0 && missing.length === 0 && <p className="text-ink-2">No documents uploaded.</p>}

      <ul className="space-y-2">
        {detail.documents.map((doc) => (
          <DocumentRow key={doc.id} doc={doc} onChanged={() => startTransition(() => router.refresh())} />
        ))}
      </ul>

      <UploadForm
        applicationId={detail.id}
        defaultKind={missing[0] ?? "questionnaire"}
        onUploaded={() => startTransition(() => router.refresh())}
      />
    </div>
  );
}

function DocumentRow({ doc, onChanged }: { doc: DocumentView; onChanged: () => void }) {
  const [retrying, setRetrying] = useState(false);
  const status = STATUS[doc.extractionStatus];
  const fields = doc.extracted ? (Object.entries(doc.extracted) as Array<[ExtractableField, unknown]>) : [];

  return (
    <li className={clsx("rounded-md border", doc.conflicts.length ? "border-high/40" : "border-line")}>
      <div className="flex items-center gap-2 px-3 py-2">
        <span aria-hidden className="grid h-7 w-6 place-items-center rounded-sm border border-line text-[8px] font-semibold text-ink-3">
          PDF
        </span>
        <div className="min-w-0 flex-1">
          <a href={doc.url} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline">
            {doc.filename}
          </a>
          <div className="text-[11px] text-ink-3">
            {KIND_LABEL[doc.kind]} · {formatDateTime(doc.uploadedAt)}
          </div>
        </div>
        <span className={clsx("inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", status.className)}>
          {doc.extractionStatus === "pending" && (
            <span aria-hidden className="size-2.5 animate-spin rounded-full border border-ink-3 border-t-transparent" />
          )}
          {status.label}
        </span>
      </div>

      {doc.conflicts.length > 0 && (
        <div className="border-t border-high/30 bg-high-soft/60 px-3 py-2">
          <p className="mb-1 text-[12px] font-semibold text-high">
            ⚠ Disagrees with the proposal form on {doc.conflicts.length} field{doc.conflicts.length === 1 ? "" : "s"}
          </p>
          <ul className="space-y-0.5 text-[12px]">
            {doc.conflicts.map((c) => (
              <li key={c.field}>
                <span className="font-medium">{c.label}:</span> form says <strong>{displayValue(c.field, c.formValue)}</strong>, this
                document says <strong>{displayValue(c.field, c.documentValue)}</strong>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[11px] text-ink-2">The score uses the form. Confirm with the broker before approving.</p>
        </div>
      )}

      {doc.extractionStatus === "failed" && (
        <div className="flex items-center gap-2 border-t border-line px-3 py-2 text-[12px]">
          <span className="flex-1 text-refer">{doc.extractionError ?? "We could not read this document."}</span>
          <button
            type="button"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await retryExtraction(doc.id);
                onChanged();
              } finally {
                setRetrying(false);
              }
            }}
            className="rounded border border-line-strong px-2 py-0.5 font-medium hover:bg-canvas disabled:opacity-50"
          >
            Retry
          </button>
        </div>
      )}

      {fields.length > 0 && (
        <details className="border-t border-line px-3 py-1.5 text-[12px]">
          <summary className="cursor-pointer text-ink-2 hover:text-ink">{fields.length} fields extracted</summary>
          <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 pb-1">
            {fields.map(([field, value]) => {
              const conflict = doc.conflicts.some((c) => c.field === field);
              return (
                <div key={field} className="contents">
                  <dt className="text-ink-3">{FIELD_LABELS[field] ?? field}</dt>
                  <dd className={clsx("tabular-nums", conflict && "font-semibold text-high")}>
                    {displayValue(field, value)}
                    {conflict && " ⚠"}
                  </dd>
                </div>
              );
            })}
          </dl>
        </details>
      )}
    </li>
  );
}

function UploadForm({
  applicationId,
  defaultKind,
  onUploaded,
}: {
  applicationId: number;
  defaultKind: DocumentKind;
  onUploaded: () => void;
}) {
  const [kind, setKind] = useState<DocumentKind>(defaultKind);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function upload(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (file.type && file.type !== "application/pdf") {
      setError("Only PDF files can be uploaded.");
      return;
    }
    setBusy(true);
    try {
      await uploadDocument(applicationId, kind, file);
      onUploaded();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void upload(e.dataTransfer.files[0]);
      }}
      className={clsx("rounded-md border border-dashed px-3 py-3", dragging ? "border-ink bg-canvas" : "border-line-strong")}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="sr-only" htmlFor="doc-kind">
          Document type
        </label>
        <select
          id="doc-kind"
          value={kind}
          onChange={(e) => setKind(e.target.value as DocumentKind)}
          className="h-7 rounded border border-line-strong bg-surface px-1.5"
        >
          {DOCUMENT_KINDS.map((k) => (
            <option key={k} value={k}>
              {KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="h-7 rounded bg-ink px-2.5 font-medium text-white disabled:opacity-50"
        >
          {busy ? "Uploading…" : "Upload PDF"}
        </button>
        <span className="text-[11px] text-ink-3">or drop a file here</span>
        <input ref={input} type="file" accept="application/pdf" className="hidden" onChange={(e) => void upload(e.target.files?.[0])} />
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[12px] text-refer">
          {error}
        </p>
      )}
      <p className="mt-2 text-[11px] text-ink-3">
        Demo:{" "}
        <a href={`/api/applications/${applicationId}/sample-questionnaire`} className="underline underline-offset-2 hover:text-ink">
          download a questionnaire that contradicts this form
        </a>
        , then upload it.
      </p>
    </div>
  );
}
