import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Local-disk document storage. `storageUrl` values in the database are paths
 * relative to this root, so moving to object storage only changes this file.
 */
export const STORAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../storage",
);

export function resolveStoragePath(storageUrl: string): string {
  const full = path.resolve(STORAGE_ROOT, storageUrl);
  if (!full.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error("Storage path escapes the storage root");
  }
  return full;
}

export async function saveFile(storageUrl: string, bytes: Buffer): Promise<void> {
  const full = resolveStoragePath(storageUrl);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, bytes);
}

export function readStoredFile(storageUrl: string): Promise<Buffer> {
  return readFile(resolveStoragePath(storageUrl));
}

/** Keep letters, digits, dots, dashes and underscores; everything else becomes a dash. */
export function safeFilename(name: string): string {
  const cleaned = path.basename(name).replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 120) || "document.pdf";
}
