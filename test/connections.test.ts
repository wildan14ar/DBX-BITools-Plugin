import { expect, test } from "bun:test";
import { normalizeState } from "../src/dashboard";
import { createBackup, parseBackup } from "../src/lib/backup";
import {
  applyConnectionMap, connectionInfo, connectionSources, findConnectionId, missingConnectionMessage, resolveState, suggestConnection,
  accessNote, databasesQuery,
} from "../src/lib/connections";

const office = [
  { id: "o1", name: "Main", dialect: "postgres" },
  { id: "o2", name: "Warehouse", dialect: "clickhouse" },
  { id: "o3", name: "Unused", dialect: "mysql" },
];
const home = [
  { id: "h1", name: "Local", dialect: "postgres" },
  { id: "h2", name: "warehouse", dialect: "clickhouse" },
];
const panel = (id: string, extra: object) => ({ id, chartType: "bar", title: id, sql: "SELECT 1", config: {}, ...extra });
const saved = normalizeState({
  dashboards: [
    { id: "d1", title: "Sales", panels: [
      panel("a", { connectionId: "o1" }),
      panel("b", { connectionId: "o2", database: "gold" }),
      panel("c", { targetConnection: "Warehouse" }),
      panel("t", { chartType: "text", connectionId: "o3" }),
    ] },
    { id: "d2", title: "Stock", panels: [panel("e", { connectionId: "o1" }), panel("g", { connectionId: "gone" })] },
  ],
  activeDashboardId: "d1",
  defaultQueryConnectionId: "o1",
});
const panels = (state: typeof saved) => Object.fromEntries(state.dashboards.flatMap((d) => d.panels).map((p) => [p.id, p]));

test("unknown connections are not replaced by the first one", () => {
  const state = resolveState(saved, home, "h1");
  expect(panels(state).a.connectionId).toBe("o1");
  expect(findConnectionId(panels(state).a, home)).toBe("");
  expect(findConnectionId({ connectionId: "", targetConnection: "Nope" }, home)).toBe("");
  expect(missingConnectionMessage({ connectionId: "", targetConnection: "Nope" }, home)).toContain('"Nope"');
});

test("only older MCP panels, saved with the plugin connection, use the default", () => {
  const state = resolveState({ dashboards: [{ id: "d", title: "D", panels: [
    panel("x", {}), panel("y", { connectionId: "plugin" }), panel("z", { connectionId: "plugin", targetConnection: "warehouse" }),
  ] }] }, home, "h1", ["plugin"]);
  expect(Object.values(panels(state)).map((p) => p.connectionId)).toEqual(["", "h1", "h2"]);
});

test("a duplicated name is ambiguous unless the panel's own connection exists", () => {
  const twins = [{ id: "t1", name: "Main" }, { id: "t2", name: "main" }];
  expect(findConnectionId({ connectionId: "", targetConnection: "Main" }, twins)).toBe("");
  expect(findConnectionId({ connectionId: "t2", targetConnection: "Main" }, twins)).toBe("t2");
});

test("a backup names the connections it uses and nothing else about them", () => {
  const text = createBackup(saved, undefined, office.map((conn) => ({ ...conn, host: "10.0.0.1", database: "x" })));
  expect(JSON.parse(text).connections).toEqual(office.slice(0, 2));
  expect(text).not.toContain("10.0.0.1");
  expect(parseBackup(text)?.connections).toHaveLength(2);
  const single = JSON.parse(createBackup(saved, "d2", office));
  expect(single.connections.map((conn: { id: string }) => conn.id)).toEqual(["o1"]);
});

test("backups without usable connection names still open", () => {
  const raw = JSON.parse(createBackup(saved));
  delete raw.connections;
  expect(parseBackup(JSON.stringify(raw))?.connections).toEqual([]);
  expect(parseBackup(JSON.stringify({ ...raw, connections: [{ id: 5 }] }))?.connections).toEqual([]);
});

test("sources group panels by connection and are matched by id or name", () => {
  const sources = connectionSources(saved, office.map(connectionInfo));
  expect(sources.map((s) => [s.name, s.panels, s.dashboards, s.databases])).toEqual([
    ["Main", 2, ["Sales", "Stock"], []],
    ["Warehouse", 2, ["Sales"], ["gold"]],
    ["", 1, ["Stock"], []],
  ]);
  expect(sources.map((s) => suggestConnection(s, home))).toEqual(["", "h2", ""]);
  expect(sources.map((s) => suggestConnection(s, office))).toEqual(["o1", "o2", ""]);
  // Same name, other database type: not the same connection.
  expect(suggestConnection(sources[1], [{ id: "m", name: "Warehouse", dialect: "mysql" }])).toBe("");
});

test("choices bind panels, and open ones link up by name later", () => {
  const known = office.map(connectionInfo);
  const [main, warehouse] = connectionSources(saved, known);
  const mapped = applyConnectionMap(saved, known, { [warehouse.key]: "h1" }, home);
  const result = panels(resolveState(mapped, home, "h2"));
  expect([result.b.connectionId, result.c.connectionId]).toEqual(["h1", "h1"]);
  expect(findConnectionId(result.a, home)).toBe("");
  expect(findConnectionId(result.g, home)).toBe("");
  expect(result.b.database).toBe("gold");
  expect(findConnectionId(result.a, [...home, { id: "h9", name: "Main" }])).toBe("h9");
  // Left open on purpose: the same-named connection must not take over.
  const open = panels(applyConnectionMap(saved, known, { [main.key]: "h1" }, home));
  expect(findConnectionId(open.b, home)).toBe("");
  expect(findConnectionId(open.c, home)).toBe("");
});

test("a refused first query says what to do", () => {
  expect(accessNote(new Error("Data access to this connection was denied for this plugin session"))).toContain("Reopen");
  expect(accessNote("PLUGIN_DATA_ACCESS_NOT_GRANTED: the user has not granted this plugin access")).toContain("denied");
  expect(accessNote(new Error("Connection is not open"))).toContain("Open it there");
  expect(accessNote(new Error("syntax error"))).toBe("");
});

test("only known kinds of databases can list what they hold", () => {
  expect(databasesQuery({ id: "1", name: "A", dbType: "ClickHouse" })).toContain("system.databases");
  expect(databasesQuery({ id: "1", name: "A", dbType: "oracle" })).toBe("");
});
