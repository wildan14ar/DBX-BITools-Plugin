<div align="center">
  <img src="assets/plugin.svg" width="96" alt="BITools logo" />
  <h1>BITools</h1>
  <p><strong>Business Intelligence dashboards built inside DBX — powered by your existing connections.</strong></p>
  <p>
    <img src="https://img.shields.io/badge/version-0.20.97-blue.svg" alt="version" />
    <img src="https://img.shields.io/badge/license-Apache--2.0-green.svg" alt="license" />
    <img src="https://img.shields.io/badge/DBX-%3E%3D0.6-orange.svg" alt="DBX version" />
    <img src="https://img.shields.io/badge/stack-React%20%7C%20Rust-575fc9.svg" alt="stack" />
  </p>
  <p>
    <a href="https://wildan14ar.github.io/DBX-BITools-Plugin/">User guide</a> ·
    <a href="#-features">Features</a> ·
    <a href="#-quick-start">Quick Start</a> ·
    <a href="#-mcp-tools">MCP Tools</a> ·
    <a href="#-ethics--attribution">Ethics</a> ·
    <a href="#-contributing">Contributing</a> ·
    <a href="#-license">License</a>
  </p>
</div>

---

BITools is a workbench plugin for [DBX](https://github.com/t8y2/dbx). It builds dashboards on top of connections and read-only query execution that the host already provides — no own driver, Prisma schema, or Python engine.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/overview-dark.webp" />
  <img src="docs/images/overview.webp" alt="A sales dashboard in BITools with key figures, a combined bar and line chart, and a donut" />
</picture>

**New here?** The [user guide](https://wildan14ar.github.io/DBX-BITools-Plugin/) explains everything step by step with pictures. Offline, open `docs/index.html` in a browser. This README is the technical reference. All pictures show a fictional shop.

## ✨ Features

- 📊 **Multiple dashboards** at the root or inside a folder tree. Drag to sort or nest them, search in closed folders, and widen the sidebar for long names.
- 📈 **41 chart types**: Text, KPI, Table (plain/pivot), Bar, Line, Area, Pie, Combo (bar + line, dual axis), Scatter, Gauge, Funnel, Treemap, Waterfall, Heatmap, Histogram, Progress (value vs target), Filter, Sunburst, Radar, Box Plot, Bullet, Sankey, Calendar Heatmap, Word Cloud, Gantt, Packed Bubble, Sparkline, Map, Mixed (combine bar/line/area with dual axes), Pareto, Candlestick (prices, with moving averages), Cohort (retention), Org Chart, Breakdown (decomposition tree), Influencers (key influencers), Network, Chord, State timeline, Parallel coordinates, Rose, and Mermaid diagrams, typed or [filled from a query](docs/mermaid.md). Bar/Line/Area support stacking by a series column.
- 🔎 **Filter bar** above the charts: searchable lists, a calendar with quick periods, number ranges and text, added to the SQL for you.
- 🥧 **Readable by default**: a pie shows its 5 largest items and joins the rest into *Other*; bars show 10.
- 🧱 **12-column canvas** with `react-grid-layout` — drag and resize panels in edit mode; view mode keeps the same static layout.
- ⚙️ **Inspector** with chart type, axes, aggregation, styles, title styling, padding, pivot settings, connection and database pickers, and read-only SQL.
- 🔌 **Host-powered data**: `host.connections:read` lists connections; `queryData()` runs SQL. Filter values are escaped into `{{column}}` placeholders.
- 🎨 **Theme-aware**: consumes DBX `--color-*`, `--radius-*`, and `--font-*` tokens, with fallbacks for the CLI dev host.
- ⏱️ **Auto-refresh** per dashboard, from every 5 seconds to every hour, or off.
- 💾 **Portable backup**: save one dashboard from its `⋮` menu in the sidebar or all of them under *Backup and import*, and import either there or from `+`.
- 📄 **Table pagination**: plain and pivot tables show 50 rows per page with `Prev`/`Next` controls; the page survives auto-refresh.
- 🖼️ **Full-dashboard export**: *Export* in the topbar saves a PNG image, a PDF or an HTML page (not while editing) and captures the whole canvas; DBX's native save dialog lets you choose the local destination, with a browser download fallback. Per-panel image, HTML, XLSX and CSV downloads are in the card menu, also only outside edit mode.
- ⚡ **Near-instant MCP sync**: workbench state is re-read every second, so tool writes show up without a manual reload.
- 🎨 **Color palettes** per chart or for a whole dashboard, matched to the DBX light and dark themes, plus custom colors.
- 📅 **Relative dates**: *This month*, *Last 7 days* and more, in the filter or as its default.
- 🗂️ **Tabs** within a dashboard, **drill-down** to a tab or another dashboard, and a **presentation mode** that moves through dashboards.
- 📖 **Metric dictionary**: agreed definitions, shown on charts and read by AI tools.
- 🤖 **42 MCP tools** for dashboards, panels, metrics, history, folders and settings via a Rust sidecar.

## 🧰 Stack

| Layer | Technology |
| --- | --- |
| UI | React 19, TypeScript, Vite 8, Bun, Tailwind CSS v4 |
| Canvas | react-grid-layout v2 |
| Charts | ECharts 6 and Mermaid 13 (bundled locally), html-to-image |
| Sidecar | Rust, `dbx-plugin-sdk` v0.1 |
| Packaging | `@dbx-app/plugin-cli` |

## 🚀 Quick Start

Requirements: Node.js 22+, Bun, Rust stable, DBX ≥ 0.6 (desktop, or [web/Docker](#dbx-in-docker)).

```bash
bun install
bun test
bun run typecheck
npx @dbx-app/plugin-cli dev --path . --port 5190
```

Open **http://127.0.0.1:5190** exactly — the dev host rejects requests with a different `Host` header. The dev host is Host API 1.0.0, so query/storage features are unavailable there and surface as a toast instead.

## 📦 Build & Install

The easiest way is the official marketplace: in DBX, open **Plugin Center → Marketplace**, search for **BITools** and install it. A new version appears there after DBX has reviewed it.

Unsigned packages for Linux, Windows and macOS are on the [releases page](https://github.com/wildan14ar/DBX-BITools-Plugin/releases). To build one yourself:

```bash
bun run build
npx @dbx-app/plugin-cli package .
```

Native projects produce a target-specific package, for example `dist/io.github.wildan14ar.bitools-0.20.97-linux-x64.dbxp`.

To install a downloaded or self-built package:

1. Enable **Plugin Center → Settings → developer options → allow unsigned development packages**.
2. Click **Install .dbxp** in that settings page and select the package.
3. Restart DBX if the **BITools** workbench does not appear.

See [CONTRIBUTING.md](CONTRIBUTING.md) for development conventions.

### DBX in Docker

BITools also runs in the web version of DBX (`t8y2/dbx`). A DBX server refuses unsigned packages until you allow them:

```yaml
environment:
  - DBX_PASSWORD=change-me
  - DBX_ALLOW_UNSIGNED_PLUGINS=1
volumes:
  - dbx-data:/app/data
```

Then install the `linux-x64` or `linux-arm64` package in the Plugin Center. With this setting, anyone who has the DBX password can install native code on the server, so keep it off the public internet.

Dashboards are stored on the server, in the `/app/data` volume, and everyone who opens this DBX sees the same ones. The open dashboard, its filter values and the collapsed folders are kept per browser. Up to 0.20.78 the web version kept dashboards in the browser; they move to the server the first time that browser opens a newer version.

## 🗂️ Project Layout

```text
src/App.tsx                    # layout composition
src/hooks/                     # workspace state, queries, storage sync, sidebar drag
src/components/Sidebar.tsx     # folder tree, search, menus
src/components/FilterBar.tsx   # filter bar; FilterPicker.tsx holds the choices
src/components/PanelCard.tsx   # panel shell, card menu, layout handle
src/components/Inspector.tsx   # chart config + live preview
src/components/charts/         # chart visuals
src/components/editor/         # shared config controls
src/lib/                       # chart options, SQL filters, storage, merge, backup
src/dashboard.ts               # model + normalization
engine/src/main.rs             # Rust sidecar server
engine/src/core/               # storage.rs, util.rs
engine/src/tools/              # MCP catalog and tool modules
docs/                          # user guide, published with GitHub Pages
```

## 💾 Data & Backup

State lives under key `dashboard` in `plugin-data/io.github.wildan14ar.bitools/ui-storage.json`. The BITools engine does all the reading and writing, for the workbench and for AI tools: it replaces the file in one step, lets one writer in at a time, and refuses a save that is based on an older version. `host.storage` is only used by DBX versions that do not report `fileTransfer.drop`, and in the web version for what is open in that browser. The file stores folders, dashboards, panel configs, SQL, filter values, collapsed folders and refresh interval — never credentials or query results.

> ⚠️ The plugin ID changed from `io.github.wildan14ar.dbx-bi` to `io.github.wildan14ar.bitools`. Old data lives in the previous plugin-data directory and is not read automatically — export a dashboard from the old plugin before switching, then import it here.

- **Export:** `⋮` beside a dashboard in the sidebar → *Export*; *Backup and import* → *Back up all dashboards* for everything
- **Import:** `+` or *Backup and import* in the sidebar → *Import a backup* (full backups replace the workspace; dashboard backups merge and keep your other filters and settings)
- **BITools connections:** *Connections* at the bottom of the sidebar creates named connections that link to a DBX connection and database. Panels use the name, so after a move or restore you only change the link. *Edit* opens a row, which is saved or cancelled on its own. Existing panels can be converted there with *Convert*. Removing one leaves its panels on the DBX connection it linked to. The first time a DBX connection is chosen, DBX asks whether BITools may read it; the answer can be changed in Plugin Center → Installed.
- **Match connections:** DBX gives every connection a random ID, so a backup also records the name and type of the DBX connections it uses (never hosts or passwords). An import first shows a page where you choose the DBX connection for each one; the same ID or a unique matching name is preselected. A dashboard import reuses BITools connections you already have.
- A panel whose connection no longer exists shows an error instead of querying another connection.

## 🤖 MCP Tools

| Access | Tools |
| --- | --- |
| Read-only | `bitools_ping`, `bitools_connection_info`, `bitools_list_dashboards`, `bitools_get_dashboard`, `bitools_export_dashboard`, `bitools_get_panel_status`, `bitools_list_versions`, `bitools_list_metrics`, `bitools_list_folders`, `bitools_get_settings`, `bitools_list_resources`, `bitools_read_resource`, `bitools_list_prompts`, `bitools_get_prompt` |
| Needs approval | `bitools_build_dashboard`, `bitools_export_workspace`, `bitools_duplicate_dashboard`, `bitools_duplicate_panel`, `bitools_set_tabs`, `bitools_restore_version`, `bitools_save_metric`, `bitools_delete_metric`, `bitools_create_dashboard`, `bitools_rename_dashboard`, `bitools_delete_dashboard`, `bitools_add_panel`, `bitools_update_panel`, `bitools_delete_panel`, `bitools_set_panel_layout`, `bitools_reorder_panels`, `bitools_create_folder`, `bitools_rename_folder`, `bitools_delete_folder`, `bitools_move_dashboard`, `bitools_move_folder`, `bitools_save_connection`, `bitools_delete_connection`, `bitools_set_filter_value`, `bitools_set_filter_values`, `bitools_clear_filters`, `bitools_set_refresh_interval`, `bitools_set_folder_collapsed` |

Enable **Plugin Center → Installed → Built-in AI tools**, create and open a **BITools** connection, attach it to the conversation, and enable the plugin toolset in **Settings → MCP → Capabilities**.

**Building in one call:** `bitools_build_dashboard` creates a dashboard with all its panels, tabs, filters and links. It checks everything first; with any problem it saves nothing and lists them all. `validateOnly` only checks. Adding or changing a single panel and setting filter values are checked in the same way: unknown options, wrong values, column names instead of numbers and SQL that does not read are refused with what is allowed.

**Backup:** `bitools_export_workspace` writes everything to a file in `exports/` in the plugin data folder. Importing stays in the workbench, because it can replace the workspace and needs you to match the connections.

**Seeing the result:** the sidecar cannot query DBX, so the workbench reports how each panel's last run went (error, row count, column names, cut off or not; never the rows) and `bitools_get_panel_status` reads it. The dashboard has to be open in BITools. Panels an AI tool just wrote are loaded even when they are off screen. The reports are in `panel-status.json` in the plugin data folder.

Agents should read `bitools://layout-guide` before building a dashboard: it defines the 12-column grid, a practical panel recipe, and the requirement to call `add_panel` sequentially. The first row should be a `text` panel describing the dashboard's purpose, data source, refresh cadence and filters — text panels, and mermaid diagrams without placeholders, need no SQL or connection. Full context is also available through the `layout-guide` prompt, and chart-specific keys, with the type, allowed values, default and meaning of each, through `bitools://chart-config`.

**Map charts** (5 variants) and **Mixed charts** have comprehensive MCP documentation:
- Use `mapNote` in `bitools://chart-config` for detailed map usage (choropleth, bubble, effect, flow, heatmap)
- Use `mixedNote` in `bitools://chart-config` for mixed chart configuration (combining bar/line/area with dual axes)
- Mermaid diagrams: `mermaidNote` in `bitools://chart-config` and the examples in `bitools://skills/mermaid`; every diagram is drawn as a test before it is saved, so a mistake is refused with its line
- Skills documentation (`bitools://skills/data-analyst` and `bitools://skills/business-analyst`) includes when to use these chart types
- Maps are bundled and work offline: Indonesia by its 38 provinces or 514 regencies and cities, and the world or a part of it by country
- Bubble, effect, heatmap and flow maps take latitude/longitude (WGS84 decimal degrees) or region names (`placeBy`)
- Mixed charts support unlimited series, each configurable: column, type, axis, colors, labels

On the external `dbx-mcp` server the tools are named `dbx_bitools__<tool>`. They appear directly only when **Settings → MCP → Capabilities → Advanced settings → External plugin tool delivery** is set to **List directly (default)**. With **Lazy discovery**, only the meta tools `dbx_plugin_list`, `dbx_plugin_tools` and `dbx_plugin_call` are advertised.

Write tools stay hidden until they are approved in **Settings → MCP → Capabilities → BITools → Review**. Raising the access ceiling alone is not enough; `approvedTools` must contain them. The BITools connection must be open and attached to the conversation.

Every chart reads through a **BITools connection**, which holds the DBX connection and the database. `add_panel` and `update_panel` take its name as `targetConnection` and refuse anything else; `bitools_get_settings` lists the names. `bitools_save_connection` creates, relinks or renames one; it takes the DBX connection name, which the workbench links the next time it reads the change. In the Inspector, too, a chart can only choose a BITools connection. Older charts linked directly to DBX keep working until they are converted.

Tool writes change plugin storage directly. The workbench polls storage every second, so the sidebar updates without a manual reload. Polling is skipped while Edit mode is active; saving then merges both sides, and your edit wins when the same value changed in both. Panels created by `add_panel` use the same complete config defaults as the workbench, and `add_panel` accepts a `config` object to set chart options (table mode, axes, pivot columns, title styling, etc.). Older/incomplete panel configs are filled from those defaults when the workbench loads.

## 🔢 Numbers, KPIs and rows

- **Number format** per chart, and per column in tables: currency, percent, decimals, a short form (`1.2M`) and the separators.
- **KPI comparison** with the previous row, a previous value or a target, plus a small trend line.
- **Cell colors** in tables, from rules such as "below the target column is red".
- **Rows to load**: a query returns up to 1,000 rows by default and 5,000 at most (the DBX limit). A panel that hits its limit shows `⚠ First … rows`, because its totals can be too low; group the data in SQL instead.

## 🔍 Full table values

Long values are cut off with `…` in a table. Rest the pointer on one to see all of it.

## 🗂️ Tabs, drill-down and presentation

<img src="docs/images/tab-products.webp" alt="The Products tab of a dashboard with a treemap, a bar chart and a stacked area chart" />

- **Tabs:** *Edit → + Add tabs*. The charts you have stay in the first tab. The open tab can be renamed, moved or removed; its charts then move to the tab beside it. **Tab** in Chart Config moves one chart, and *All tabs* suits shared filters. Filters work on every tab. PNG and PDF export the open tab.
- **Drill-down:** under **Click opens** in Chart Config, choose a tab or another dashboard. A click on the KPI, mark or table row goes there with the filters both sides share and the clicked value, when a filter there is named like the result column. To go back, choose the tab or dashboard you came from. It replaces click-to-filter for that chart. When the names differ, choose under **Click opens** which column fills which filter (`drill.params`).
- **Detail page of one record**, like `/user/:id`: see below.
- **Present:** shows this dashboard, its folder or all of them in turn, scrolling through long ones first. Arrow keys move, `Esc` ends. It uses the full screen if DBX allows that, otherwise the whole plugin tab.
- **Loading:** only panels on or near the screen are queried; the rest load when you scroll to them, and before an export.

### A page per user, order or shop

<img src="docs/images/detail-page.webp" alt="A User detail dashboard opened from a list, with the user's name in the title" />

1. Make a dashboard *User detail* whose charts use the column `user_id`. Add a filter on `user_id` of type *One option* with the query `SELECT user_id, name FROM users`.
2. In that filter, set **Show as** to `name` and **Choice** to *Required*. Charts that use the filter now wait until a user is chosen, and the title becomes *User detail: Budi*. With tabs, only the tabs that show the filter wait.
3. In the table with all users, set **Click opens** to *User detail*, and its *User* row to the column with the id. That column may be hidden in the table.

A click without a value, such as an empty id, opens the page with nothing chosen instead of the user from before. The list of names holds at most 5,000 rows; a user beyond it opens as usual, with the id in the title.

## 📖 Metrics

<img src="docs/images/metrics.webp" alt="The Metrics page with definitions, formulas and targets" />

**Metrics** in the sidebar holds your own definitions: name, definition, SQL, unit and target. Link a chart under **Metric** in Chart Config to show the definition at its title. AI tools read them as `bitools://metrics` before they write SQL or explain a result, and can add confirmed ones; the prompt `draft-metrics` proposes a first list from your dashboards. Backups include them.

## 🖱️ Click to filter

Outside Edit mode, clicking a bar, slice, point or table cell sets the dashboard filter with the same name as that result column; clicking it again clears the filter. Choose another filter, or turn it off, under **Click to filter** in Chart Config.

## 🕘 Backup and history

<img src="docs/images/history.webp" alt="The History page with earlier versions and Restore buttons" />

- **Backup → Back up all dashboards** in the sidebar saves everything in one file; **Import a backup** restores it.
- **History** keeps the last 20 versions of each dashboard, whenever you or an AI tool changes or deletes it. They are stored by the sidecar in `history/` inside the plugin data folder, not in backups.
- Auto-refresh is set per dashboard and can be turned off.

## 🧩 MCP resources & prompts

DBX's plugin MCP bridge currently exposes only tools (`mcp/tools` + `mcp/call`), so resources and prompts are provided as read-only tools rather than MCP `resources/*` / `prompts/*` methods:

- `bitools_list_resources` / `bitools_read_resource` — saved dashboards as `bitools://dashboard/<id>`, plus `bitools://settings` (including the BITools connections), `bitools://chart-config` (including the palettes), `bitools://layout-guide`, `bitools://metrics` and three skills: `bitools://skills/data-analyst` (explore, query, check, chart, report) `bitools://skills/business-analyst` (metrics, drivers, variance, recommendations) and `bitools://skills/mermaid` (diagrams, with examples).
- `bitools_list_prompts` / `bitools_get_prompt` — reusable templates: `dashboard-summary`, `panel-insight`, `build-dashboard`, `analyze-data`, `business-review`, `check-dashboard`, `draft-metrics`, `filter-guide`, `layout-guide`.

The skills live in `engine/src/skills/*.md`; your company's own metric definitions belong on the Metrics page. They were written for BITools, drawing on the `data` and `finance` plugins in [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins).

## 🔎 Dashboard filters

<img src="docs/images/filter-dates.webp" alt="The date filter with quick periods and a calendar" />

All filters of a dashboard sit in one bar above the charts. Each is a button that shows its value and opens the choices: a list with search, a calendar with quick periods, a number range or a text. `×` clears one filter, **Reset** goes back to the defaults. Clicking beside an open filter keeps what you chose; `Esc` drops it. Values are stored per dashboard.

In Edit mode, **+ Add filter** adds one, and clicking a filter opens its settings: name, type, column, where the options come from, default, and which other filter its options follow. A filter is stored as a `filter` panel; its position only sets the order in the bar, and filters with only dates, numbers, text or fixed options run no query. **Filters on this chart** in Chart Config shows which filters reach a chart. Supported types:

| Type | Control | Injected SQL |
| --- | --- | --- |
| `enum` | List, one choice | `column = 'value'` |
| `multi_enum` | List, several choices | `column IN ('a', 'b')` |
| `date_range` | Quick period, or a calendar | `column >= 'from'` / `column < 'day after to'` |
| `number_range` | Two number inputs | `column >= 100` / `column <= 500` |
| `text_contains` | Text input | `lower(column) LIKE lower('%value%')` |

Filters are **injected automatically** into every non-filter panel whose SQL references the filter's `column` (or uses `SELECT *` on a table, which may have that column; name the columns to keep a filter out). The condition goes into the outermost `SELECT` that references the column, or around a subquery or CTE that only makes it with `AS` (ClickHouse accepts such a name in `WHERE`, so there it stays inside) (every branch of a `UNION`), before `GROUP BY` / `ORDER BY` / `LIMIT`; an existing `WHERE` containing `OR` is grouped first. Values are escaped and columns validated. The filter panel's own result stays unfiltered so its options remain complete. PNG/PDF exports and presentations show the active filters as text above the charts.

Explicit placeholders are still supported when you need custom placement:

- `{{key}}` → escaped literal (legacy behaviour).
- `{{?key:column}}` → `1=1` when empty, otherwise `column = 'value'`.
- `{{?key_from:column}}` / `{{?key_to:column}}` → `>=` / `<=`; a date in `_to` includes that whole day.

Relative periods are `today`, `yesterday`, `last_7_days`, `last_30_days`, and `this_`/`last_` with `week`, `month`, `quarter` and `year`. They are stored as `@this_month` in both `<key>_from` and `<key>_to` and become dates when the query runs, in the time zone of your computer. Weeks start on Monday; "this month" runs to its last day.

Changing a filter re-runs the panels it affects automatically. MCP can drive the same state with `bitools_set_filter_value`, `bitools_set_filter_values` and `bitools_clear_filters` (all accept an optional `dashboardId`).

## 🎛️ Chart configuration

<img src="docs/images/chart-gallery.webp" alt="Fifteen of the chart types in BITools" />

<img src="docs/images/chart-config.webp" alt="Chart Config beside a dashboard in Edit mode" />

**Items to show:** pie shows the 5 largest items, bar, combo and funnel 10, treemap and pareto 20. Pie, treemap and pareto join the rest into *Other*, so shares stay right. Hours, dates and other sequences are shown in full. Change it for good under **Items to show** in Chart Config (`limit`, 0 for all; `groupOther`), or just for now with the *Top 5* list in the card header, which appears when something is left out.

<img src="docs/images/text-styles.webp" alt="Text panels as a section title, a note and callouts" />

**Candlestick** needs one row per period with date, open, high, low and close, and optionally volume. Columns with those names (or buka, tertinggi, terendah, tutup) are found by themselves; choose them in Chart Config when they are called otherwise. `movingAverages: [5, 20]` adds average lines, and the slider below the chart chooses the range. Line, bar and area charts can have the same averages and slider, except stacked charts (no averages) and horizontal bars (neither).

**Charts for analysis:**

| Chart | Rows to return | Good to know |
| --- | --- | --- |
| Breakdown (`decomposition`) | one per combination, such as region, channel, product, `SUM(sales)` | Click a part to split it further, or choose another column above it. With `compareColumn` it shows what explains the change. Only for amounts that add up. |
| Influencers (`drivers`) | one per record, not grouped: the outcome and what may explain it | Shows groups that differ clearly from all other rows. That is an association, not a proven cause. For a text outcome fill in `outcomeValue`, such as `resigned`. |
| Network (`network`) | from, to, amount, group | Zoom with the buttons, drag to move. Shows the 300 strongest links. |
| Chord (`chord`) | from, to, amount | For 3 to 12 groups that exchange with each other. |
| States (`statetimeline`) | item, start, state, and an end if there is one | Without an end a state lasts until the next one. |
| Parallel (`parallel`) | a name, a group and 3 to 10 numbers | Drag along an axis to select lines. |
| Rose (`rose`) | category, value | The area of a petal is the value. |

**Text panels** have a `textStyle`: `section` (the first line is the title), `note` or `callout` (with a `tone`: `info`, `good`, `warning`, `critical`), and a `textSize`. They understand `## heading`, `**bold**`, `*italic*`, lists and `[links](https://…)`; a link copies its address, because DBX does not let plugins open websites. Text panels without a `textStyle` keep their single heading `level`.

ECharts panels share these options where they apply: `colors`, `legend`, `showLabels`, `axisTitleX`, `axisTitleY`, `sort` (`none`/`asc`/`desc`), `limit` and `opacity`. Per-type options: `smooth`/`areaOpacity` (line/area), `movingAverages`/`rangeSlider`/`visiblePoints` (line/bar/area/candlestick), `labelMode`/`minAngle` (pie/funnel), `barColor`/`lineColor`/`lineSmooth`/`barOpacity` (combo), `symbolSizeRange`/`colorScale`/`trendLine` (scatter), `unit`/`precision`/`showPointer`/`thresholds` (gauge/progress), `gap` (funnel), `breadcrumb`/`roam` (treemap), `positiveColor`/`negativeColor`/`showTotal` (waterfall), `colorRange`/`cellLabels`/`min`/`max` (heatmap), `densityMode` (histogram), and `pageSize`/`showTotals`/`rowHeight` (table). `thresholds` color the range up to each value (0–1). The Inspector shows only the options a chart type supports; the full list per type is in `engine/src/chart-config.json` and is served to agents as `bitools://chart-config`.

Filters also support `defaultValue` (`from..to` for ranges, or a period such as `@this_month` for dates), `searchable` (always show the search box) `dependsOn` for cascading options, `labelColumn` (show a name for an id) and `required` (charts wait for a choice). Quote columns that contain spaces, such as `"order date"`. Options or multi-select values that contain commas are written as a JSON array: `["PT Maju, Tbk", "CV A"]`.

## ⚖️ Ethics & Attribution

BITools is an **independent, community-maintained** plugin. It is **not affiliated with, endorsed by, or sponsored by DBX or t8y2**, and does not claim to be an official DBX product.

- DBX and the DBX name are trademarks of their respective owners; the BITools logo is separate.
- The plugin requires DBX to run, so documentation should say “a plugin for DBX” rather than present it as a standalone database app.
- License notices for dependencies are preserved in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) and [NOTICE](NOTICE).
- Contributions must not imply official endorsement or reuse upstream logos without permission.

## 🤝 Contributing

Contributions are welcome — bug reports, docs, chart improvements, and new MCP tools. Start with [CONTRIBUTING.md](CONTRIBUTING.md). Do not submit ordinary plugin source to `t8y2/dbx`; that repo is for the plugin host, SDK, CLI, schemas, docs, and official examples.

## 📄 License

Licensed under the [Apache License 2.0](LICENSE).
