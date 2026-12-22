import { expect, test } from "bun:test";
import { readStoredState, writeStoredState } from "../src/lib/storage";

function memoryStorage(data: Record<string, unknown> = {}) {
  return {
    data,
    get: async (key: string) => data[key],
    set: async (key: string, value: unknown) => { data[key] = value; },
    delete: async (key: string) => { delete data[key]; },
  };
}
const big = { dashboards: [{ id: "d", title: "Big", content: "x".repeat(300_000) }] };
const small = { dashboards: [{ id: "d", title: "Small" }] };

test("round-trips small and chunked states", async () => {
  const storage = memoryStorage();
  await writeStoredState(storage, small);
  expect(await readStoredState(storage)).toEqual(small);
  await writeStoredState(storage, big);
  expect(await readStoredState(storage)).toEqual(big);
});

test("a state that shrinks below the chunk limit replaces the old chunks", async () => {
  const storage = memoryStorage();
  await writeStoredState(storage, big);
  await writeStoredState(storage, small);
  expect(await readStoredState(storage)).toEqual(small);
  expect(Object.keys(storage.data).some((key) => key.startsWith("dashboard:chunk:"))).toBe(false);
});

test("shrinking also works on hosts without storage.delete", async () => {
  const { get, set } = memoryStorage();
  await writeStoredState({ get, set }, big);
  await writeStoredState({ get, set }, small);
  expect(await readStoredState({ get, set })).toEqual(small);
});

test("recovers a state an older sidecar wrote at the storage root", async () => {
  const storage = memoryStorage({ ...small, refreshIntervalMs: 5000 });
  expect(await readStoredState(storage)).toEqual({ ...small, refreshIntervalMs: 5000 });
});
