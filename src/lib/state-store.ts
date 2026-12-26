import { stableKey } from "./merge";
import { readStoredState, writeStoredState } from "./storage";
import type { HostStorage } from "./storage";
import type { DbxHost } from "../types";

type Dict = Record<string, unknown>;
type Item = Dict & { id: string };

/** Where the dashboards are kept. */
export interface StateStore {
  read: () => Promise<unknown>;
  /** Throws a StoreConflict when someone else saved since the last read. */
  write: (state: unknown) => Promise<void>;
}

export class StoreConflict extends Error {
  constructor() { super("Someone else is saving too. Try again."); }
}

const VIEW_KEY = "view";
/** What a person looks at; everyone on a shared server has their own. */
const VIEW_FIELDS = ["activeDashboardId", "filterValues", "collapsedFolderIds"] as const;

interface View {
  activeDashboardId?: unknown;
  filterValues: Dict;
  collapsedFolderIds: unknown;
  /** The server's values at the last save: another value there comes from an AI tool. */
  seen: { filterValues: Dict; collapsedFolderIds: unknown };
}

const dict = (value: unknown): Dict => value && typeof value === "object" && !Array.isArray(value) ? value as Dict : {};
const items = (value: unknown): Item[] =>
  Array.isArray(value) ? value.filter((item): item is Item => typeof dict(item).id === "string") : [];
const same = (a: unknown, b: unknown) => stableKey(a) === stableKey(b);

function viewOf(state: Dict, server: Dict): View {
  return {
    activeDashboardId: state.activeDashboardId,
    filterValues: dict(state.filterValues),
    collapsedFolderIds: state.collapsedFolderIds,
    seen: { filterValues: dict(server.filterValues), collapsedFolderIds: server.collapsedFolderIds },
  };
}

function withView(server: Dict, view: View | null): Dict {
  if (!view) return server;
  const theirs = dict(server.filterValues);
  const filterValues: Dict = {};
  for (const id of new Set([...Object.keys(theirs), ...Object.keys(view.filterValues)])) {
    const value = same(theirs[id], view.seen.filterValues[id]) ? view.filterValues[id] : theirs[id];
    if (value !== undefined) filterValues[id] = value;
  }
  return {
    ...server,
    activeDashboardId: view.activeDashboardId ?? server.activeDashboardId,
    filterValues,
    collapsedFolderIds: same(server.collapsedFolderIds, view.seen.collapsedFolderIds)
      ? view.collapsedFolderIds
      : server.collapsedFolderIds,
  };
}

/** Adds what only this browser had to what the server has; nothing on the server changes. */
export function addMissing(server: Dict, local: Dict): Dict {
  const taken = items(server.biConnections);
  const names = new Set(taken.map((item) => item.name));
  const renamed = new Map<unknown, string>();
  const biConnections = [...taken];
  for (const item of items(local.biConnections)) {
    const known = taken.find((other) => other.name === item.name);
    if (known && known.connectionId === item.connectionId && known.database === item.database) continue;
    let name = String(item.name);
    // Charts find their connection by name, so another one needs another name.
    for (let number = 2; names.has(name); number += 1) name = `${String(item.name)} (${number})`;
    names.add(name);
    if (name !== item.name) renamed.set(item.name, name);
    biConnections.push({ ...item, name, id: taken.some((other) => other.id === item.id) ? `${item.id}-${name}` : item.id });
  }
  const extra = (key: string) => {
    const ids = new Set(items(server[key]).map((item) => item.id));
    return items(local[key]).filter((item) => !ids.has(item.id));
  };
  const dashboards = extra("dashboards").map((dashboard) => ({
    ...dashboard,
    panels: items(dashboard.panels).map((panel) =>
      renamed.has(panel.targetConnection) ? { ...panel, targetConnection: renamed.get(panel.targetConnection) } : panel),
  }));
  return {
    ...local,
    ...server,
    biConnections,
    folders: [...items(server.folders), ...extra("folders")],
    metrics: [...items(server.metrics), ...extra("metrics")],
    dashboards: [...items(server.dashboards), ...dashboards],
  };
}

/** The state in the engine's data folder. The engine saves it in one piece, and only on top of what was read last. */
function engineState(invoke: NonNullable<DbxHost["invoke"]>) {
  let current: Dict | null = null;
  let revision = "";
  return {
    current: () => current,
    async fetch() {
      const reply = dict(await invoke("storage/read", { revision }));
      if (reply.unchanged) return;
      if (typeof reply.revision !== "string") throw new Error("The BITools engine did not return the dashboards.");
      revision = reply.revision;
      current = reply.state ? dict(reply.state) : null;
    },
    async send(state: Dict) {
      const reply = dict(await invoke("storage/write", { state, revision }));
      if (reply.conflict) throw new StoreConflict();
      if (typeof reply.revision !== "string") throw new Error("The BITools engine did not save the dashboards.");
      revision = reply.revision;
      current = state;
    },
  };
}

/** For the desktop: one person, so the view is part of the state. */
function desktopStore(invoke: NonNullable<DbxHost["invoke"]>): StateStore {
  const engine = engineState(invoke);
  return {
    async read() {
      await engine.fetch();
      return engine.current();
    },
    write: (state) => engine.send(dict(state)),
  };
}

/** For DBX in a browser: the dashboards on the server, and the view in this browser. */
function serverStore(invoke: NonNullable<DbxHost["invoke"]>, browser: HostStorage): StateStore {
  const engine = engineState(invoke);
  let view: View | null = null;
  let opened = false;

  async function keepView(next: View) {
    view = next;
    // Losing the view is no reason to fail a save.
    try { await browser.set(VIEW_KEY, next); } catch { /* best effort */ }
  }

  /** Before 0.20.79 the web version kept everything in the browser: bring that along once. */
  async function open() {
    const saved = await browser.get(VIEW_KEY);
    if (saved) {
      const stored = dict(saved);
      const seen = dict(stored.seen);
      view = {
        activeDashboardId: stored.activeDashboardId,
        filterValues: dict(stored.filterValues),
        collapsedFolderIds: stored.collapsedFolderIds,
        seen: { filterValues: dict(seen.filterValues), collapsedFolderIds: seen.collapsedFolderIds },
      };
      return;
    }
    const local = dict(await readStoredState(browser));
    if (!["dashboards", "folders", "metrics", "biConnections"].some((key) => items(local[key]).length)) return;
    await retryConflicts(async () => {
      await engine.fetch();
      await engine.send(addMissing(engine.current() ?? {}, local));
    });
    await keepView(viewOf(local, engine.current() ?? {}));
  }

  return {
    async read() {
      if (!opened) {
        await open();
        opened = true;
      }
      await engine.fetch();
      const server = engine.current();
      return server && withView(server, view);
    },
    async write(value) {
      const state = dict(value);
      const known = engine.current();
      const shared = known
        ? { ...state, ...Object.fromEntries(VIEW_FIELDS.map((key) => [key, known[key]])) }
        : state;
      // Choosing a filter or another dashboard is nobody else's business.
      if (!known || !same(shared, known)) await engine.send(shared);
      await keepView(viewOf(state, shared));
    },
  };
}

/** Repeats a read-and-write when someone else saved in between. */
export async function retryConflicts<T>(task: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      if (!(error instanceof StoreConflict) || attempt >= 5) throw error;
    }
  }
}

/**
 * The AI tools change the same file as the workbench, so on DBX desktop the
 * engine does all the writing: the host storage takes one value at a time, and
 * a tool that saves in between would leave half a workspace. DBX in a browser
 * keeps the host storage in that browser, so there the engine is needed anyway.
 */
export function openStateStore(host: DbxHost): StateStore | undefined {
  const storage = host.capabilities?.storage ? host.storage : undefined;
  if (!storage) return undefined;
  // Dropping files from the OS is what DBX says only its desktop can do.
  const desktop = host.capabilities?.fileTransfer?.drop;
  if (host.invoke && desktop === true) return desktopStore(host.invoke);
  if (host.invoke && desktop === false) return serverStore(host.invoke, storage);
  return { read: () => readStoredState(storage), write: (state) => writeStoredState(storage, state) };
}
