import { errorText, notify } from "../lib/notify";
import { useEffect, useLayoutEffect, useRef } from "react";
import { keepVersions, replacedDashboards } from "../lib/history";
import { mergeStates, stateKey } from "../lib/merge";
import { openStateStore, retryConflicts } from "../lib/state-store";
import type { StateStore } from "../lib/state-store";
import type { PluginState } from "../types";

const POLL_MS = 1000;
const AUTOSAVE_MS = 400;

interface StorageSyncOptions {
  ready: boolean;
  editing: boolean;
  current: PluginState;
  /** Turns a raw stored value into a workspace state. */
  resolve: (saved: unknown) => PluginState;
  /** Shows a state that a save merged with changes from storage. */
  apply: (state: PluginState) => void;
  /** Shows changes that MCP tools wrote to storage. */
  onExternalChange: (state: PluginState) => void;
}

const hasDashboards = (saved: unknown) =>
  !!saved && typeof saved === "object" && Array.isArray((saved as { dashboards?: unknown }).dashboards);

/**
 * Keeps the workspace and plugin storage in step. MCP tools write the same
 * storage, so every save first merges what changed there since the last sync.
 */
export function useStorageSync(options: StorageSyncOptions) {
  const { ready, editing, current } = options;
  const latest = useRef(options);
  useLayoutEffect(() => { latest.current = options; });

  /** What storage held at the last sync: its raw key, and the state it stands for. */
  const synced = useRef<{ key: string; state: PluginState } | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const store = useRef<StateStore | undefined>(undefined);
  // What the host can do is known only once it is ready.
  const openStore = () => (store.current ??= openStateStore(window.dbxPlugin));

  // Reads and writes take several host calls, so they must not interleave.
  function enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.current.then(task);
    queue.current = result.catch(() => undefined);
    return result;
  }

  async function load(): Promise<unknown> {
    const storage = openStore();
    return storage ? enqueue(() => storage.read()) : null;
  }

  function markLoaded(saved: unknown, state: PluginState) {
    synced.current = { key: stateKey(saved), state };
  }

  /** Overwrites storage, for example with an imported backup. */
  async function replace(state: PluginState): Promise<void> {
    const storage = openStore();
    if (!storage) return;
    await enqueue(async () => {
      const before = synced.current?.state;
      await retryConflicts(async () => {
        await storage.read();
        await storage.write(state);
      });
      if (before) void keepVersions(replacedDashboards(before, state));
      synced.current = { key: stateKey(state), state };
    });
  }

  async function save(silent = false): Promise<boolean> {
    const storage = openStore();
    if (!storage) {
      if (!silent) notify.error("This host does not support plugin storage.");
      return false;
    }
    try {
      await enqueue(() => retryConflicts(async () => {
        const saved = await storage.read();
        const local = latest.current.current;
        const base = synced.current;
        const changed = base && hasDashboards(saved) && stateKey(saved) !== base.key;
        const stored = changed ? latest.current.resolve(saved) : base?.state;
        const next = changed && stored ? mergeStates(base.state, local, stored) : local;
        await storage.write(next);
        if (stored) void keepVersions(replacedDashboards(stored, next));
        synced.current = { key: stateKey(next), state: next };
        // Keep anything the user changed while the save was running.
        if (changed) latest.current.apply(mergeStates(local, latest.current.current, next));
      }));
      if (!silent) notify.success("Dashboards saved.");
      return true;
    } catch (error) {
      notify.error(`Save failed: ${errorText(error)}`);
      return false;
    }
  }

  // Persist sidebar/create/rename/drag changes without needing Edit → Save.
  // Not while editing: every keystroke is another state.
  const currentKey = ready && !editing ? stateKey(current) : "";
  useEffect(() => {
    if (!ready || editing) return;
    const timer = window.setTimeout(() => {
      if (synced.current?.key !== currentKey) void save(true);
    }, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [ready, editing, currentKey]);

  // MCP tools write plugin storage directly; pick up their changes in the UI.
  useEffect(() => {
    if (!ready || editing) return;
    const storage = openStore();
    if (!storage) return;
    let polling = false;
    const timer = window.setInterval(() => {
      if (polling || document.hidden) return;
      polling = true;
      enqueue(async () => {
        const saved = await storage.read();
        const base = synced.current;
        if (!base || latest.current.editing || !hasDashboards(saved)) return;
        const key = stateKey(saved);
        if (key === base.key) return;
        const remote = latest.current.resolve(saved);
        synced.current = { key, state: remote };
        latest.current.onExternalChange(mergeStates(base.state, latest.current.current, remote));
      }).catch(() => {
        // Storage may briefly be unavailable; the next tick retries.
      }).finally(() => { polling = false; });
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [ready, editing]);

  return { load, markLoaded, replace, save, savedState: () => synced.current?.state ?? latest.current.current };
}
