import type { DbxHost } from "../types";

const STORAGE_KEY = "dashboard";
const META_KEY = "dashboard:meta";
const CHUNK_KEY = "dashboard:chunk:";
const CHUNK_CHARS = 150_000;
const MAX_SINGLE_VALUE_BYTES = 200_000;
const ROOT_KEYS = [
  "folders", "activeDashboardId", "filterValues", "collapsedFolderIds",
  "refreshIntervalMs", "defaultQueryConnectionId",
];

export type HostStorage = NonNullable<DbxHost["storage"]>;

async function chunkCount(storage: HostStorage): Promise<number> {
  const meta = await storage.get(META_KEY);
  const count = meta && typeof meta === "object" ? Number((meta as { count?: number }).count) : 0;
  return Number.isFinite(count) && count > 0 ? count : 0;
}

async function readSingleValue(storage: HostStorage): Promise<unknown> {
  const saved = await storage.get(STORAGE_KEY);
  if (saved != null) return saved;
  // Sidecars up to 0.20.66 could write the state fields at the storage root.
  const dashboards = await storage.get("dashboards");
  if (!Array.isArray(dashboards)) return saved;
  const state: Record<string, unknown> = { dashboards };
  for (const key of ROOT_KEYS) {
    const value = await storage.get(key);
    if (value != null) state[key] = value;
  }
  return state;
}

export async function readStoredState(storage: HostStorage): Promise<unknown> {
  const count = await chunkCount(storage);
  if (!count) return readSingleValue(storage);
  const parts: unknown[] = [];
  for (let index = 0; index < count; index += 1) {
    parts.push(await storage.get(`${CHUNK_KEY}${index}`));
  }
  try {
    // Without a middle part the rest can still be valid JSON, but with lost content.
    if (!parts.every((part) => typeof part === "string" && part)) throw new Error("missing part");
    return JSON.parse(parts.join(""));
  } catch {
    // Never fall back to an older or empty state: the next save would keep it.
    throw new Error("The saved dashboards could not be read. Nothing was changed; reload to try again.");
  }
}

export async function writeStoredState(storage: HostStorage, state: unknown): Promise<void> {
  const text = JSON.stringify(state);
  const previousCount = await chunkCount(storage);
  const chunks: string[] = [];
  if (new TextEncoder().encode(text).length <= MAX_SINGLE_VALUE_BYTES) {
    await storage.set(STORAGE_KEY, JSON.parse(text));
    // Chunks take precedence on read, so retire them once the plain value is in place.
    if (previousCount) await storage.set(META_KEY, { count: 0 });
  } else {
    for (let index = 0; index < text.length; index += CHUNK_CHARS) {
      chunks.push(text.slice(index, index + CHUNK_CHARS));
    }
    for (let index = 0; index < chunks.length; index += 1) {
      await storage.set(`${CHUNK_KEY}${index}`, chunks[index]);
    }
    await storage.set(META_KEY, { count: chunks.length });
    // The plain value is outdated now and would use up half of the 1 MiB DBX allows.
    try { await storage.delete?.(STORAGE_KEY); } catch { /* best effort */ }
  }
  for (let index = chunks.length; index < previousCount; index += 1) {
    try { await storage.delete?.(`${CHUNK_KEY}${index}`); } catch { /* best effort */ }
  }
}
