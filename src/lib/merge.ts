type Dict = Record<string, unknown>;

const isDict = (value: unknown): value is Dict =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** JSON with sorted keys: the host and the sidecar may store keys in another order. */
export function stableKey(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item: unknown) => isDict(item)
    ? Object.fromEntries(Object.keys(item).sort().map((key) => [key, item[key]]))
    : item);
}

const known = new WeakMap<object, string>();

/** The `stableKey` of a whole workspace, worked out once per object: that takes long, and a state is replaced, never changed. */
export function stateKey(state: unknown): string {
  if (!state || typeof state !== "object") return stableKey(state);
  let key = known.get(state);
  if (key === undefined) known.set(state, key = stableKey(state));
  return key;
}

const same = (a: unknown, b: unknown) => a === b || stableKey(a) === stableKey(b);

const isIdList = (value: unknown): value is Array<Dict & { id: string }> =>
  Array.isArray(value) && value.every((item) => isDict(item) && typeof item.id === "string");

const byId = (items: Array<Dict & { id: string }>) => new Map(items.map((item) => [item.id, item]));

function merge(base: unknown, local: unknown, remote: unknown): unknown {
  if (same(local, base)) return remote;
  if (same(remote, base) || same(local, remote)) return local;

  if (isIdList(base) && isIdList(local) && isIdList(remote)) {
    const [baseMap, localMap, remoteMap] = [byId(base), byId(local), byId(remote)];
    const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);
    // Keep a local reorder; otherwise follow the order in storage.
    const [first, second] = same(ids(local), ids(base)) ? [remote, local] : [local, remote];
    return [...new Set([...ids(first), ...ids(second)])]
      .map((id) => merge(baseMap.get(id), localMap.get(id), remoteMap.get(id)))
      .filter((item) => item !== undefined);
  }

  if (isDict(base) && isDict(local) && isDict(remote)) {
    const result: Dict = {};
    for (const key of new Set([...Object.keys(remote), ...Object.keys(local)])) {
      const value = merge(base[key], local[key], remote[key]);
      if (value !== undefined) result[key] = value;
    }
    return result;
  }

  return local;
}

/**
 * Three-way merge of workspace states. Changes made on only one side are kept;
 * when both sides changed the same value, the local one wins.
 */
export function mergeStates<T>(base: T, local: T, remote: T): T {
  return merge(base, local, remote) as T;
}
