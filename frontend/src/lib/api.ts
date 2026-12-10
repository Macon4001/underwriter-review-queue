/**
 * Server-side data access: server components call the Express API directly.
 * Responses are per-request (not cached) because the queue changes as
 * underwriters decide cases.
 */
import "server-only";
import type { CaseDetail, ComparablesResponse, QueueItem } from "@uwq/shared";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://localhost:4000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(path: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BACKEND_URL}/api${path}`, { cache: "no-store" });
  } catch {
    throw new ApiError(503, "The API is not reachable. Is the backend running on " + BACKEND_URL + "?");
  }
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new ApiError(res.status, body?.error ?? `Request failed (${res.status})`);
  }
  return res.json() as Promise<T>;
}

export const getQueue = () => get<{ items: QueueItem[] }>("/applications").then((r) => r.items);
export const getCase = (id: string) => get<CaseDetail>(`/applications/${encodeURIComponent(id)}`);
export const getComparables = (id: string) =>
  get<ComparablesResponse>(`/applications/${encodeURIComponent(id)}/comparables`);
