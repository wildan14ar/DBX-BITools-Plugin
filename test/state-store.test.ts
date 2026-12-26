import { expect, test } from "bun:test";
import { StoreConflict, addMissing, openStateStore } from "../src/lib/state-store";
import type { DbxHost } from "../src/types";

type Dict = Record<string, any>;
const copy = (value: any) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

/** Like the engine: one state for everyone. */
function engine() {
  const shared = { state: null as Dict | null, number: 0, writes: 0 };
  const revision = () => shared.state ? String(shared.number) : "";
  const change = (state: Dict) => { shared.state = copy(state); shared.number += 1; };
  const invoke = async (method: string, params: any) => {
    if (method === "storage/read") {
      return shared.state && params.revision === revision() ? { unchanged: true } : { state: copy(shared.state), revision: revision() };
    }
    if (params.revision !== revision()) return { conflict: true };
    change(params.state);
    shared.writes += 1;
    return { revision: revision() };
  };
  return { shared, change, invoke };
}

function browser(invoke: DbxHost["invoke"], data: Dict = {}, drop: boolean | null = false) {
  const host = {
    ready: Promise.resolve(),
    capabilities: { storage: true, fileTransfer: drop === null ? { beginSave: true } : { drop } },
    storage: {
      get: async (key: string) => copy(data[key]) ?? null,
      set: async (key: string, value: unknown) => { data[key] = copy(value); },
    },
    invoke,
  } as DbxHost;
  return { data, open: () => openStateStore(host)! };
}

const state = (over: Dict = {}): Dict => ({
  folders: [], dashboards: [{ id: "a", title: "A", panels: [] }, { id: "b", title: "B", panels: [] }],
  metrics: [], biConnections: [], activeDashboardId: "a", filterValues: {}, collapsedFolderIds: [], ...over,
});

test("versions of DBX that do not say where they run keep using the host storage", async () => {
  const { shared, invoke } = engine();
  const one = browser(invoke, {}, null);
  await one.open().write(state());
  expect(one.data.dashboard.dashboards).toHaveLength(2);
  expect(shared.writes).toBe(0);
});

test("on the desktop only the engine writes the file, so an AI tool cannot save halfway a save", async () => {
  const { shared, change, invoke } = engine();
  const one = browser(invoke, {}, true);
  const store = one.open();
  expect(await store.read()).toBeNull();
  const big = state({ dashboards: [{ id: "a", title: "x".repeat(400_000), panels: [] }], activeDashboardId: "a" });
  await store.write(big);
  expect(shared.writes).toBe(1);
  expect(one.data).toEqual({});
  expect(await store.read()).toEqual(big);

  // The tool sees and changes everything, also what is open.
  change({ ...big, activeDashboardId: "b" });
  await expect(store.write(state())).rejects.toBeInstanceOf(StoreConflict);
  expect((await store.read() as Dict).activeDashboardId).toBe("b");
  await store.write(state());
  expect(shared.state).toEqual(state());
});

test("in a browser everyone sees the same dashboards, each with their own view", async () => {
  const { shared, invoke } = engine();
  const [one, two] = [browser(invoke), browser(invoke)];
  const [first, second] = [one.open(), two.open()];
  expect(await first.read()).toBeNull();
  await first.write(state());
  expect(one.data.dashboard).toBeUndefined();
  expect(await second.read()).toEqual(state());

  await second.write(state({ activeDashboardId: "b", filterValues: { b: { region: "North" } } }));
  expect(shared.writes).toBe(1);
  expect(await first.read()).toEqual(state());
  expect(await second.read()).toEqual(state({ activeDashboardId: "b", filterValues: { b: { region: "North" } } }));
  // Also after a reload.
  expect(await two.open().read()).toEqual(state({ activeDashboardId: "b", filterValues: { b: { region: "North" } } }));
});

test("a filter an AI tool sets reaches the browser, and choosing another one wins again", async () => {
  const { shared, change, invoke } = engine();
  const store = browser(invoke).open();
  await store.read();
  await store.write(state({ filterValues: { a: { region: "East" }, b: { year: "2026" } } }));
  change({ ...shared.state!, filterValues: { ...shared.state!.filterValues, a: { region: "South" } } });
  const seen = await store.read() as Dict;
  expect(seen.filterValues).toEqual({ a: { region: "South" }, b: { year: "2026" } });
  await store.write({ ...seen, filterValues: { ...seen.filterValues, a: { region: "West" } } });
  expect((await store.read() as Dict).filterValues.a).toEqual({ region: "West" });
});

test("a save on top of someone else's save is refused until it is read", async () => {
  const { shared, invoke } = engine();
  const [first, second] = [browser(invoke).open(), browser(invoke).open()];
  await first.read();
  await first.write(state());
  await second.read();
  await first.write(state({ dashboards: [{ id: "a", title: "New", panels: [] }] }));
  await expect(second.write(state({ dashboards: [] }))).rejects.toBeInstanceOf(StoreConflict);
  expect(shared.state!.dashboards[0].title).toBe("New");
});

test("dashboards an older version kept in the browser move to the server once", async () => {
  const { shared, change, invoke } = engine();
  change(state({ dashboards: [{ id: "s", title: "Server", panels: [] }], activeDashboardId: "s" }));
  const one = browser(invoke, { dashboard: state() });
  const seen = await one.open().read() as Dict;
  expect(seen.dashboards.map((item: Dict) => item.id)).toEqual(["s", "a", "b"]);
  expect(seen.activeDashboardId).toBe("a");
  expect(one.data.dashboard.dashboards).toHaveLength(2);
  // Deleted later: a reload must not bring it back.
  change({ ...shared.state!, dashboards: [] });
  expect((await one.open().read() as Dict).dashboards).toEqual([]);
});

test("an engine that does not answer never leads to an empty workspace", async () => {
  const store = browser(async () => { throw new Error("down"); }).open();
  await expect(store.read()).rejects.toThrow("down");
  const odd = browser(async () => ({})).open();
  await expect(odd.read()).rejects.toThrow("did not return");
});

test("a connection with a taken name moves along under another name", () => {
  const server = { biConnections: [{ id: "1", name: "Sales", connectionId: "x", database: "live" }], dashboards: [] };
  const local = {
    biConnections: [{ id: "1", name: "Sales", connectionId: "x", database: "test" }],
    dashboards: [{ id: "d", panels: [{ id: "p", targetConnection: "Sales" }] }],
  };
  const merged = addMissing(server, local) as Dict;
  expect(merged.biConnections.map((item: Dict) => [item.name, item.database])).toEqual([["Sales", "live"], ["Sales (2)", "test"]]);
  expect(merged.dashboards[0].panels[0].targetConnection).toBe("Sales (2)");
  expect(new Set(merged.biConnections.map((item: Dict) => item.id)).size).toBe(2);
  expect((addMissing(server, { ...local, biConnections: server.biConnections }) as Dict).biConnections).toHaveLength(1);
});
