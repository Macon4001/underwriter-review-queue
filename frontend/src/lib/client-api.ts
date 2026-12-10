/** Browser-side mutations. Requests go to /api, which Next.js rewrites to the backend. */
import type { DecisionAction, DocumentKind, ExtractableField, ResolutionChoice, UnderwriterRole } from "@uwq/shared";

async function send<T>(path: string, init: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const fieldErrors = body?.details?.fieldErrors as Record<string, string[]> | undefined;
    const detail = fieldErrors ? Object.values(fieldErrors).flat()[0] : undefined;
    throw new Error(detail ?? body?.error ?? `Request failed (${res.status})`);
  }
  return body as T;
}

const json = (data: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

export function recordDecision(
  id: number,
  body: { action: DecisionAction; reason?: string; adjustedPremium?: number; decidedBy: string; decidedRole: UnderwriterRole },
) {
  return send(`/applications/${id}/decision`, json(body));
}

export function bulkApprove(ids: number[], decidedBy: string) {
  return send<{ approved: number[]; skipped: number[] }>(
    "/applications/bulk-approve",
    json({ ids, decidedBy }),
  );
}

export function undoBulkApprove(ids: number[], decidedBy: string) {
  return send<{ reverted: number[]; skipped: number[] }>(
    "/applications/bulk-approve/undo",
    json({ ids, decidedBy }),
  );
}

export function uploadDocument(id: number, kind: DocumentKind, file: File) {
  const form = new FormData();
  form.append("kind", kind);
  form.append("file", file);
  return send<{ id: number }>(`/applications/${id}/documents`, { method: "POST", body: form });
}

export function resolveConflict(
  id: number,
  body: { documentId: number; field: ExtractableField; choice: ResolutionChoice; note?: string; resolvedBy: string },
) {
  return send(`/applications/${id}/conflicts/resolve`, json(body));
}

export function retryExtraction(documentId: number) {
  return send(`/documents/${documentId}/retry`, { method: "POST" });
}

export function resetDemo() {
  return send<{ applications: number; documents: number }>("/demo/reset", { method: "POST" });
}
