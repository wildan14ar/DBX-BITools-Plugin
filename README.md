# DBX BI

BI dashboards and charts for DBX using host connections and read-only queries

UI stack: **React 19 + TypeScript + Vite + Bun + Tailwind CSS v4** with a **Rust sidecar** for MCP tools. The repo was migrated from the generated Svelte template. Styling uses Tailwind utilities/`@apply` while reading DBX design tokens.

With no dashboard selected the workbench shows a home page with a create button; it no longer auto-creates a default dashboard. The header's `home` button returns to that page. Once a dashboard is selected, dashboards can live at the root or inside folders. Folders form a tree: the `⋯` menu on a folder creates a dashboard inside it or a subfolder, and folders can be dragged into other folders (or onto the root zone to unnest). Dropping onto a descendant is rejected to avoid cycles. Deleting a folder moves its dashboards and child folders up to its parent instead of deleting them. Panels can be reordered by dragging their header. All chart types from Dashboard-BITools are ported: Text, KPI, Table, Pivot, Bar, Line, Area, Pie and Filter. The right inspector mirrors the BI editor (chart type grid, axis/aggregation, style, text/table/pivot/filter config). Sources and the query engine are the host's: `host.connections:read` lists connections and `queryData()` executes the SQL. Filter panels write values into `{{column}}`, `{{column_from}}` and `{{column_to}}` placeholders with escaped SQL literals. Dashboards, folders, layouts, SQL and filter values are kept in `host.storage`; no credentials or result data are stored.

Styling consumes DBX design tokens (`--color-*`, `--radius-*`, `--font-*`), so light/dark and custom palettes follow the host. Fallbacks keep the UI readable in the CLI dev host, which does not inject the full token set.

`engines.host_api` is `1` so the CLI dev host (Host API 1.0.0) can open the workbench. Query and storage features are gated at runtime on `capabilities.dataApi` and `capabilities.storage`; real DBX 0.6+ hosts advertise them, the dev host does not, so the UI shows a toast there instead of calling a missing method.

## MCP tools

The Rust sidecar exposes 20 tools:

- Read: `dbx_bi_ping`, `dbx_bi_connection_info`, `dbx_bi_list_dashboards`, `dbx_bi_get_dashboard`, `dbx_bi_list_folders`, `dbx_bi_get_settings`
- Write (approval required): `dbx_bi_create_dashboard`, `dbx_bi_rename_dashboard`, `dbx_bi_delete_dashboard`, `dbx_bi_add_panel`, `dbx_bi_update_panel`, `dbx_bi_delete_panel`, `dbx_bi_set_panel_layout`, `dbx_bi_reorder_panels`, `dbx_bi_create_folder`, `dbx_bi_rename_folder`, `dbx_bi_delete_folder`, `dbx_bi_move_dashboard`, `dbx_bi_set_filter_value`, `dbx_bi_set_refresh_interval`, `dbx_bi_set_folder_collapsed`

They are available to the built-in AI assistant after the user enables **Plugin Center → Installed → Built-in AI tools** and attaches a **DBX BI** connection. They are also declared on the external `dbx-mcp` server via `external_tools: true` with `read`/`write` access levels (subject to MCP capability enablement and a saved connection).

For manifest fields, Host API, debugging, packaging, and marketplace publishing, see the [plugin development guide](https://dbxio.com/en/docs/plugin-development).

## Structure

```text
src/App.tsx                       # layout composition only
src/hooks/useDashboardWorkspace.ts# host init, state, storage, CRUD, DnD, queries
src/components/Sidebar.tsx        # folders + dashboard list
src/components/PanelCard.tsx      # panel shell, drag handle, visual dispatch
src/components/Inspector.tsx      # editor-style chart config (right side)
src/components/charts/            # ported visuals: text, KPI, table, pivot,
                                  # ECharts (bar/line/area/pie), filter, heading
src/components/editor/controls.tsx# segmented/range/color controls
src/lib/chart.ts                  # ECharts option builder + aggregation
src/lib/sql.ts                    # safe filter placeholder rendering
src/dashboard.ts                  # pure panel/dashboard model logic
src/types.ts                      # shared types
engine/src/main.rs                # Rust sidecar server
engine/src/core/                  # storage.rs, util.rs
engine/src/tools/                 # mod.rs (MCP catalog/dispatch), dashboard.rs,
                                  # panel.rs, folder.rs, settings.rs
```

## Develop

Install dependencies and run the browser development host:

```bash
bun install
bun test
bun run typecheck
npx @dbx-app/plugin-cli dev --path . --port 5190
```

Commit `bun.lock`. Release CI installs with `bun install --frozen-lockfile`; Node.js 22+ is still required because the DBX CLI dev host and packaging tool run on Node.

The UI is compiled from `src/` into `ui/`. The generated `window.dbxPlugin` bridge exposes DBX context, locale, theme and backend methods to the React workbench. Use the real DBX host for final integration testing.

Build an unsigned universal candidate with `bun run build && npx @dbx-app/plugin-cli package .`.

DBX renders plugin UIs in a sandboxed iframe. `window.alert`, `window.confirm` and `window.prompt` never open a dialog there — they return `undefined`, `false` and `null` without raising an error — so use an in-page dialog instead. `dbx-plugin dev` reports such calls in the debug panel and `dbx-plugin package` warns about them.

## Release

Publish the unsigned candidate for review. If this repository is registered with `autoUpdate: true`, DBX Store automatically creates or updates a candidate PR; otherwise, submit one candidate PR to `t8y2/dbx-store:main` with the release and artifact metadata. A submission Issue is not required. DBX Store signs approved official releases and updates the same PR with the installable package.

`.dbx-store.json` holds the listing text DBX Store shows for this plugin (name, description, icon, license, release notes). Update `releaseNotes` for every release: the store copies it into the listing as-is and only falls back to the GitHub Release body when it is missing or unchanged from the previous release.

Do not submit ordinary plugin source to `t8y2/dbx`; that repository accepts plugin host, SDK, CLI, schema, documentation, and official-example changes.
