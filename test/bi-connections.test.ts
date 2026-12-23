import { expect, test } from "bun:test";
import { normalizeState } from "../src/dashboard";
import { createBackup, importSources, mergeBackup, parseBackup, prepareImport } from "../src/lib/backup";
import {
  applyConnectionEdits, applyConnectionMap, connectionEditError, connectionInfo, connectionSources, missingConnectionMessage,
  resolveState, resolveTarget, suggestConnection, usualConnection,
} from "../src/lib/connections";
import type { PluginState } from "../src/types";

const dbx = [
  { id: "c1", name: "Main", dialect: "postgres" },
  { id: "c2", name: "Warehouse", dialect: "clickhouse" },
];
const known = dbx.map(connectionInfo);
const sales = { id: "b1", name: "Sales data", connectionId: "c2", database: "gold" };
const panel = (id: string, extra: object) => ({ id, chartType: "bar", title: id, sql: "SELECT 1", config: {}, ...extra });
const state = normalizeState({
  dashboards: [
    { id: "d1", title: "Sales", panels: [
      panel("a", { targetConnection: "sales DATA" }),
      panel("b", { targetConnection: "Sales data", database: "silver" }),
      panel("t", { chartType: "text", sql: "" }),
    ] },
    { id: "d2", title: "HR", panels: [panel("c", { connectionId: "c1", database: "hr" }), panel("e", { connectionId: "c1", database: "hr" })] },
  ],
  biConnections: [sales, { id: "b2", name: "Spare", connectionId: "", database: "" }],
});
const panels = (value: PluginState) => Object.fromEntries(value.dashboards.flatMap((d) => d.panels).map((p) => [p.id, p]));
const target = (value: PluginState, id: string, conns = dbx) => resolveTarget(panels(value)[id], value.biConnections, conns);

test("panels query where their BITools connection points", () => {
  expect(target(state, "a")).toEqual({ connectionId: "c2", database: "gold" });
  expect(target(state, "b")).toEqual({ connectionId: "c2", database: "silver" });
  expect(target(state, "a", [dbx[0]]).connectionId).toBe("");
  expect(missingConnectionMessage(panels(state).a, dbx, state.biConnections)).toContain('"Sales data" is not linked');
});

test("a BITools connection wins over a DBX connection with the same name", () => {
  const bi = [{ id: "x", name: "Main", connectionId: "c2", database: "" }];
  expect(resolveTarget({ connectionId: "", targetConnection: "Main" }, bi, dbx).connectionId).toBe("c2");
});

test("MCP panels keep the name, not the plugin connection", () => {
  const raw = structuredClone(state);
  raw.dashboards[0].panels[0].connectionId = "plugin";
  expect(panels(resolveState(raw, dbx, "c1", ["plugin"])).a.connectionId).toBe("");
});

test("stored connections are cleaned up and names stay unique", () => {
  const cleaned = normalizeState({ biConnections: [sales, { ...sales, id: "b9", name: "SALES data" }, { id: "b8", name: " " }, 5, { id: "b7", name: "Ok" }] });
  expect(cleaned.biConnections).toEqual([sales, { id: "b7", name: "Ok", connectionId: "", database: "" }]);
});

test("renaming, relinking and removing keep panels working", () => {
  const renamed = applyConnectionEdits(state, known, [{ ...sales, name: " Omzet ", connectionId: "c1", database: "pg" }], [], {}, dbx);
  expect(target(renamed, "a")).toEqual({ connectionId: "c1", database: "pg" });
  expect(panels(renamed).a.targetConnection).toBe("Omzet");
  // The other connections stay, and the order does not change.
  expect(renamed.biConnections.map((bi) => bi.name)).toEqual(["Omzet", "Spare"]);
  const removed = applyConnectionEdits(state, known, [], ["b1"], {}, dbx);
  expect(removed.biConnections.map((bi) => bi.id)).toEqual(["b2"]);
  expect(target(removed, "a")).toEqual({ connectionId: "c2", database: "gold" });
  expect(target(removed, "b")).toEqual({ connectionId: "c2", database: "silver" });
});

test("direct panels move to a new connection with their shared database", () => {
  const source = connectionSources(state, known).find((item) => !item.alias)!;
  expect([source.name, source.sharedDatabase]).toEqual(["Main", "hr"]);
  const edit = { id: "n1", name: "Main", connectionId: "c1", database: "hr", from: source.key };
  const next = applyConnectionEdits(state, known, [...state.biConnections, edit], [], {}, dbx);
  expect(panels(next).c).toMatchObject({ connectionId: "", targetConnection: "Main", database: "" });
  expect(target(next, "c")).toEqual({ connectionId: "c1", database: "hr" });
  expect("from" in next.biConnections[2]).toBe(false);

  const mixed = structuredClone(state);
  mixed.dashboards[1].panels[1].database = undefined;
  expect(connectionSources(mixed, known).find((item) => !item.alias)!.sharedDatabase).toBe("");
  const kept = applyConnectionEdits(mixed, known, [{ ...edit, database: "" }], [], {}, dbx);
  expect([target(kept, "c").database, target(kept, "e").database]).toEqual(["hr", ""]);
});

test("a new connection does not capture panels that meant the DBX one", () => {
  const raw = structuredClone(state);
  raw.dashboards[1].panels[0].targetConnection = "Main";
  const next = applyConnectionEdits(raw, known, [{ id: "n", name: "Main", connectionId: "c2", database: "" }], [], {}, dbx);
  expect(target(next, "c").connectionId).toBe("c1");
});

test("names must be filled in and unique", () => {
  expect(connectionEditError([{ ...sales, name: " " }])).toContain("needs a name");
  expect(connectionEditError([sales, { ...sales, id: "z", name: "sales data " }])).toContain("used twice");
  expect(connectionEditError([sales])).toBe("");
});

test("after a move only the link of the BITools connection changes", () => {
  const backup = parseBackup(createBackup(state, undefined, dbx))!;
  const other = [{ id: "z1", name: "Prod", dialect: "clickhouse" }, { id: "z2", name: "warehouse", dialect: "clickhouse" }];
  const source = connectionSources(backup.state, backup.connections).find((item) => item.alias === "Sales data")!;
  expect([source.name, source.panels, suggestConnection(source, other)]).toEqual(["Warehouse", 2, "z2"]);
  const mapped = applyConnectionMap(backup.state, backup.connections, { [source.key]: "z1" }, other, { [source.key]: "prod_gold" });
  expect(target(mapped, "a", other)).toEqual({ connectionId: "z1", database: "prod_gold" });
  expect(panels(mapped).a).toEqual(panels(backup.state).a);
});

test("a dashboard backup carries only the connections it uses and reuses local ones", () => {
  const backup = parseBackup(createBackup(state, "d1", dbx))!;
  expect(backup.state.biConnections.map((bi) => bi.id)).toEqual(["b1"]);
  expect(backup.connections.map((conn) => conn.id)).toEqual(["c2"]);
  const empty = normalizeState({});
  expect(mergeBackup(empty, prepareImport(empty, backup)).biConnections).toEqual([sales]);
  // The same connection, renamed here and pointing elsewhere.
  const here = normalizeState({ biConnections: [{ ...sales, name: "Omzet", connectionId: "c1", database: "x" }] });
  const prepared = prepareImport(here, backup);
  expect(importSources(here, prepared)).toEqual([]);
  const merged = mergeBackup(here, { ...prepared, state: applyConnectionMap(prepared.state, prepared.connections, {}, [...dbx, { id: "o", name: "Omzet" }]) });
  expect(merged.biConnections).toEqual(here.biConnections);
  expect(target(merged, "a")).toEqual({ connectionId: "c1", database: "x" });
});

test("a connection an MCP tool linked by name is linked when it is loaded", () => {
  const load = (connectionName: string, conns = dbx, connectionId = "") =>
    resolveState({ biConnections: [{ ...sales, connectionId, connectionName }] }, conns, "c1").biConnections[0];
  expect(load("warehouse")).toEqual(sales);
  expect(load("c2")).toEqual(sales);
  // Unknown or ambiguous names stay open instead of picking one.
  expect(load("Gone")).toEqual({ ...sales, connectionId: "", connectionName: "Gone" });
  expect(load("Warehouse", [...dbx, { id: "c3", name: "Warehouse", dialect: "mysql" }]).connectionId).toBe("");
  expect(load("Main", dbx, "c2")).toEqual(sales);
});

test("saving one row leaves the other connections and panels alone", () => {
  const next = applyConnectionEdits(state, known, [{ ...sales, database: "silver" }], [], {}, dbx);
  expect(next.biConnections).toEqual([{ ...sales, database: "silver" }, state.biConnections[1]]);
  expect(next.dashboards[1]).toEqual(state.dashboards[1]);
  // An ambiguous name stays open until its own row is saved.
  const twins = [...dbx, { id: "c3", name: "Twin", dialect: "mysql" }, { id: "c4", name: "Twin", dialect: "mysql" }];
  const raw = structuredClone(state);
  Object.assign(raw.dashboards[1].panels[0], { connectionId: "", targetConnection: "Twin" });
  const kept = applyConnectionEdits(raw, twins.map(connectionInfo), [], ["b2"], {}, twins);
  expect(target(kept, "c", twins).connectionId).toBe("");
});

test("a new chart starts on the connection its neighbors use and never on a DBX one", () => {
  const [first, second] = state.biConnections;
  const charts = state.dashboards[0].panels;
  expect(usualConnection(charts, state.biConnections)).toBe(first.name);
  expect(usualConnection([], [second])).toBe(second.name);
  expect(usualConnection([], state.biConnections)).toBe("");
  const fresh = normalizeState({ dashboards: [{ id: "d", title: "D", panels: [panel("n", {})] }], defaultQueryConnectionId: "c1" });
  const loaded = resolveState(fresh, dbx, "c1", ["plug"]);
  expect(target(loaded, "n").connectionId).toBe("");
  expect(missingConnectionMessage(panels(loaded).n, dbx)).toContain("Chart Config");
});
