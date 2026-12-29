use serde_json::{json, Map, Value};

use crate::core::storage::{dashboards, read_raw};
use crate::core::util::{required_str, tool_text, tool_value};
use crate::tools::check::OPTIONS;
use crate::tools::metric::list_metrics;
use crate::tools::panel::CHART_TYPES;
use crate::tools::settings::get_settings;

const SETTINGS_URI: &str = "bitools://settings";
const CONFIG_URI: &str = "bitools://chart-config";
const LAYOUT_URI: &str = "bitools://layout-guide";
const METRICS_URI: &str = "bitools://metrics";
const ANALYST_URI: &str = "bitools://skills/data-analyst";
const BUSINESS_URI: &str = "bitools://skills/business-analyst";
const MERMAID_URI: &str = "bitools://skills/mermaid";
const DASHBOARD_PREFIX: &str = "bitools://dashboard/";

/// Config keys per chart type, shared with the workbench Inspector.
pub fn chart_catalog() -> Value {
    serde_json::from_str(include_str!("../chart-config.json")).expect("chart-config.json is valid")
}

pub fn list_resources() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let mut resources = vec![
        json!({
            "uri": SETTINGS_URI,
            "name": "BITools settings",
            "description": "BITools connections, filter values, refresh interval and collapsed folders.",
            "mimeType": "application/json"
        }),
        json!({
            "uri": CONFIG_URI,
            "name": "BITools chart config",
            "description": "Chart types, supported configuration keys and color palettes.",
            "mimeType": "application/json"
        }),
        json!({
            "uri": LAYOUT_URI,
            "name": "BITools layout guide",
            "description": "Mandatory grid and connection rules and a proven panel recipe before creating dashboards.",
            "mimeType": "application/json"
        }),
        json!({
            "uri": METRICS_URI,
            "name": "Company metrics",
            "description": "The company's own definitions of its numbers. They win over any general definition.",
            "mimeType": "application/json"
        }),
        json!({
            "uri": ANALYST_URI,
            "name": "Data analyst skill",
            "description": "How to answer a data question: explore the tables, write correct SQL, check the result, pick the chart and report.",
            "mimeType": "text/markdown"
        }),
        json!({
            "uri": BUSINESS_URI,
            "name": "Business analyst skill",
            "description": "How to choose metrics, explain why a result moved and recommend actions, with formulas for sales, stock, marketplace, people and finance.",
            "mimeType": "text/markdown"
        }),
        json!({
            "uri": MERMAID_URI,
            "name": "Mermaid diagram skill",
            "description": "How to draw processes, tables, timelines and hierarchies with chartType mermaid, written by hand or filled with the rows of a query, with tested examples.",
            "mimeType": "text/markdown"
        }),
    ];
    for dashboard in dashboards(state) {
        let id = dashboard.get("id").and_then(Value::as_str).unwrap_or("");
        let title = dashboard.get("title").and_then(Value::as_str).unwrap_or("Untitled");
        resources.push(json!({
            "uri": format!("{DASHBOARD_PREFIX}{id}"),
            "name": title,
            "description": "Dashboard definition with panels, SQL and chart config.",
            "mimeType": "application/json"
        }));
    }
    tool_value(&json!({ "resources": resources }))
}

pub fn read_resource(args: &Value) -> Value {
    let uri = match required_str(args, "uri") {
        Ok(value) => value.to_string(),
        Err(error) => return tool_text(&error, true),
    };
    if uri == SETTINGS_URI {
        return get_settings();
    }
    if uri == METRICS_URI {
        return list_metrics();
    }
    if uri == CONFIG_URI {
        let catalog = chart_catalog();
        return tool_value(&json!({
            "chartTypes": CHART_TYPES,
            "commonConfig": catalog["commonConfig"],
            "chartConfig": catalog["chartConfig"],
            "options": *OPTIONS,
            "optionNote": "options tells for every key its type, allowed values, default and meaning; chartConfig tells which keys a chart type has. Only set what should differ from the default. In bitools_update_panel null puts a key back to its default.",
            "columnNote": "Every *Column and pivot*Col key is a zero-based index into the SQL result columns.",
            "thresholdNote": "thresholds: [{ value, color }] with value 0..1; each color applies up to its value.",
            "palettes": ["blue", "orange", "teal", "violet", "green", "pink", "red", "classic"],
            "colorNote": "palette picks one of palettes (default blue); use the same one across a dashboard. Leave out colors, colorRange, barColor, lineColor and thresholds unless the user asks for specific ones: the defaults follow the DBX light or dark theme and stay distinct for color-blind readers.",
            "filterTypes": ["enum", "multi_enum", "date_range", "number_range", "text_contains"],
            "filterConfig": ["key", "label", "column", "type", "options", "defaultValue", "searchable", "dependsOn", "labelColumn", "required"],
            "filterNote": "multi_enum values are 'a,b', or a JSON array string when a value contains a comma. Ranges store <key>_from and <key>_to; their defaultValue is 'from..to'. Quote column names that contain spaces. labelColumn names another column of the filter's query to show in the list, such as a name for an id. required: true makes the charts it changes wait until something is chosen and adds the choice to the title.",
            "datePresets": catalog["datePresets"],
            "dateNote": "A date_range defaultValue can be a period that moves along with the calendar: '@' and a name from datePresets, such as '@this_month'. As a filter value, set the same text in both <key>_from and <key>_to. Give a dashboard with dates a default period, so that it opens fast and up to date.",
            "numberNote": "format: { style: number|currency|percent|ratio, currency: 'IDR', decimals, compact, locale: 'id-ID' }. percent shows 25 as 25%, ratio shows 0.25 as 25%, compact shortens 1200000. Use the same locale in every panel. Tables set it per column: columnFormats: { '2': { style: 'currency' } }. lineFormat is the format of a combo chart's line.",
            "kpiNote": "agg can also be 'last'. compare: previous_row (last row against the row before it), previous_column or target_column (compareColumn holds the other value). compareLabel names it, such as 'vs last month'; lowerIsBetter flips the color. sparkline draws the value column row by row, so return rows from old to new.",
            "tableNote": "colorRules: [{ column, op: <|<=|>|>=|=|!=, value or compareColumn, color: good|warning|critical }]; the first matching rule colors the cell.",
            "clickNote": "Clicking a category or table cell sets the dashboard filter whose key or column has the same name as the result column. clickFilter names another filter key; 'none' turns it off.",
            "drillNote": "drill makes a click on a kpi, a mark or a table row open something instead of filtering: { dashboardId } another dashboard, { tab } a tab of this dashboard by title, or both. Filters with the same key go along, and so do clicked values whose result column is named like a filter there. params maps the others: { filterKey: 'result column name' }. The column may be hidden in the table.",
            "detailNote": "A detail page for one record, such as a user, is a dashboard of its own. Build it first: a filter panel with SELECT user_id, name FROM users and filter { key: 'user_id', column: 'user_id', type: 'enum', labelColumn: 'name', required: true }, and charts whose SQL uses user_id. Then build the list as a table with drill: { dashboardId: <detail>, params: { user_id: 'id' } }. Use enum, not text_contains, because 42 would also find 142.",
            "metricNote": "metric names an entry of bitools://metrics; the panel title then shows its definition.",
            "defaultLimit": catalog["defaultLimit"],
            "limitNote": "limit is how many items a chart shows, picked by largest value; leave it out for defaultLimit of the chart type, set 0 for all. Dates, hours and other sequences are never cut by default. Pie and treemap join the rest into Other, so return every category from SQL instead of using LIMIT; groupOther: false leaves the rest out.",
            "rowsNote": "maxRows (default 1000, at most 5000) is how many rows a query may return. Rows beyond it are missing from every total, so aggregate in SQL instead of loading raw rows.",
            "gaugeNote": "chartType 'gauge' shows a single value against a range (min..max, default 0..100). Use thresholds: [{ value: 0.6, color: 'warning' }, { value: 0.8, color: 'good' }] to color the arc by ratio. hide the pointer with showPointer: false. unit and precision control the detail label. Best for completion %, score, ratio — not for values that need comparison across categories (use bullet instead).",
            "histogramNote": "chartType 'histogram' shows the distribution of a single numeric column. bins (default 10) controls how many buckets; min/max bound the range. densityMode shows proportion instead of count. Best for checking spread, skew and outliers — for a few categories use bar instead.",
            "pieNote": "chartType 'pie' shows shares of a whole. pieMode: 'donut' (default, with donutThickness 10..80%) or 'pie'. limit defaults to 5 slices; the rest join into 'Other'. groupOther: false drops the rest. minAngle hides tiny slices. For more than 5 categories, prefer bar or treemap.",
            "progressNote": "chartType 'progress' shows one value against a target or max as a horizontal bar. valueColumn and targetColumn; showPercent adds the % label. thresholds color by ratio (0..1): [{ value: 0.6, color: 'critical' }, { value: 0.8, color: 'warning' }]. For categories with target, use bullet instead.",
            "scatterNote": "chartType 'scatter' plots 2 numeric columns (xColumn, yColumn). sizeColumn makes points bigger by value. colorColumn groups points by a category, with colorScale for custom group colors. trendLine draws a linear regression. Best for correlation, outliers, and size-vs-weight comparisons.",
            "textNote": "chartType 'text' shows config.content; it needs no SQL, connection or database by default, but if a SQL is given the first row's columns can be used in the content as {column_name} placeholders. textStyle: section (first line is the title, the lines below a short description; puts a heading above a group of charts, w=12 h=1 or 2), note (default) or callout (a tinted box with an icon). tone gives a callout its meaning: info, good, warning or critical. textSize: small, medium or large. Content may use '## heading', '**bold**', '*italic*', '- ' and '1. ' lists and [text](https://...); other Markdown and HTML show as typed. A link copies its address, because DBX does not let plugins open websites. Numbers written in text do not update with the data or the filters, so name the period they belong to — UNLESS they are {placeholders} filled by the query. level is the old way to set one heading size and turns formatting off; use textStyle instead. Example: 'Stok terakhir di {kota}: {jumlah} unit' with SELECT kota, jumlah FROM stok.",
            "mapNote": "chartType 'map' draws bundled maps, offline. mapRegion: indonesia (38 provinces), indonesia-districts (514 kabupaten and kota; mapProvince 'Jawa Barat' shows one province, which reads far better than all at once) or world (241 countries and territories), or a part of the world: asean, asia, middle-east, africa, europe, north-america, south-america, oceania. mapType: choropleth colors regions by value (compare regions), bubble and effect draw sized points (places and their size; effect ripples, for a few places that need attention), heatmap shows density of many points, flow draws arrows with a width by value (routes, transfers). 3d raises regions by value (a trial that needs WebGL; harder to compare than choropleth, so use it only when asked). mapDrill: true with indonesia-districts starts at the provinces and a click opens the kabupaten and kota of one: return districts, which are joined per province with yAgg (default sum; a rate per province cannot be told from district rates). Default result columns: choropleth region, value; bubble and effect lat, lon, value, name; heatmap lat, lon, value; flow from lat, from lon, to lat, to lon, value, from name, to name. With placeBy 'region' no coordinates are needed: bubble, effect and heatmap take region, value and flow takes from region, to region, value. Set regionColumn, toNameColumn, and sizeColumn (bubble, effect) or yColumn (the others) for another order. Region names ignore case, accents and punctuation; common short forms and codes work, such as Jabar, DIY, NTB, province code 32, USA, ID or Jepang. A kota needs the word: 'Bandung' or 'KAB. BANDUNG' is the regency and 'Kota Bandung' the city, while 'Surabaya' is enough where no regency has that name; district codes are those of Kemendagri with their dot, such as 32.73. Rows of one region are added up, so aggregate rates in SQL to one row per region. Names that are not on the map are listed on the panel. Zoom: mapZoom at the start, minZoom and maxZoom as limits, mapCenter, mapRoam. mapScale 'steps' suits skewed values. A click filters or drills by region, like in a bar chart.",
            "paretoNote": "chartType 'pareto' answers which few items make up most of a total: bars from large to small and a line with their cumulative share. xColumn category, yColumn value; the items that reach cutoff (default 80 percent) together stand out. Return every category without LIMIT, or the shares are wrong. Amounts of zero or less are left out.",
            "candlestickNote": "chartType 'candlestick' shows how a price moved per period: return one row per day (or week, month) with date, open, close, low and high, and optionally volume, ORDER BY date. Columns named open, high, low, close, volume (or buka, tertinggi, terendah, tutup) are found by name in any order; with other names the order is date, open, close, low, high, so set openColumn, closeColumn, lowColumn and highColumn when it differs. One symbol at a time: filter on the symbol. movingAverages [5, 20] adds average lines of the close. It starts at the last 60 periods; the slider reaches the rest, up to maxRows (default 1000, rows beyond it are the newest ones when sorted by date, so raise it or select a period). Green is up and red is down; positiveColor and negativeColor change that. Only for prices with open, high, low and close: for sales or stock use line with movingAverages and rangeSlider.",
            "cohortNote": "chartType 'cohort' shows retention: rows are groups, columns the periods since they started. Return one row per group and period: categoryColumn group such as '2026-01', periodColumn 0, 1, 2 and so on, valueColumn how many are still there. Period 0 must be present, because it is the size of the group. Leave out periods that have not happened yet, or they look like a loss. cohortMode value shows numbers instead of shares.",
            "treeNote": "chartType 'tree' draws an org chart or other hierarchy: nodeColumn id, parentColumn id of the row above, nameColumn and detailColumn (such as the job title) as text. A row whose parent is empty or not in the result is at the top, so filter with care and raise maxRows for more than 1000 rows. For large organisations select one division. It shows people by name: check that the readers may see them.",
            "decompositionNote": "chartType 'decomposition' (Breakdown) lets the reader take a total apart: each level splits the part picked in the one before it by another column, and a click opens the next. Return one row per combination of the split columns with SUM of the amount: SELECT region, channel, product, SUM(sales) AS sales ... GROUP BY 1, 2, 3. compareColumn, the amount of the period before, turns it into what explains the change. Only for amounts that add up, not for averages, rates or distinct counts. Without splitColumns it starts with the column in which one part stands out most. Two to five split columns; w=8 or more, h=5 or more.",
            "driversNote": "chartType 'drivers' (Key influencers) looks for the groups whose average outcome differs clearly from all other rows. Return one raw row per record (not grouped; raise maxRows up to 5000, and sample at random when there are more): the outcome in valueColumn, 0 by default, and the columns that may explain it. The outcome is a number, yes/no, or a text with outcomeValue. Numbers with many values become four ranges. Leave out ids, and columns that only restate the outcome, such as an exit date for resigned. Each column is looked at on its own, so two that move together both show up: write that they are associated, not that they are the cause. For fair data on people, check whether showing it is appropriate.",
            "networkNote": "chartType 'network' shows who is linked to whom: one row per link with sourceColumn, targetColumn and valueColumn (-1 counts rows). Equal links are added up, dots grow with their total. colorColumn is the group of the source. directed: false when a link has no direction. Readable up to about 60 dots: select the strongest links in SQL. For stages that follow each other use sankey, for reporting lines tree, for a few groups that exchange with each other chord.",
            "chordNote": "chartType 'chord' shows how much moves between the members of one group in both directions, such as transfers between departments: sourceColumn, targetColumn, valueColumn. Best with 3 to 12 members; for more use heatmap.",
            "stateTimelineNote": "chartType 'statetimeline' shows in which state each item was and when: one row per change with categoryColumn item, startColumn date and time, stateColumn state, ORDER BY item and time. Without endColumn a state lasts until the next one of the same item, and the last one until the newest time in the data; to let it run until now, return an end column with COALESCE(end, now()). Up to about 8 states and 30 items. For tasks with a plan use gantt.",
            "parallelNote": "chartType 'parallel' compares records on 3 to 10 measures at once: one line per row, one axis per numeric column, each with its own scale. xColumn is the name, colorColumn a group with a few values. Dragging along an axis selects lines. It shows patterns and outliers; for exact values use table.",
            "roseNote": "chartType 'rose' draws a petal per category whose area is the value. Use it for cycles such as months, days or wind directions; to compare amounts exactly use bar. Values of zero or less are left out. limit defaults to 12, sequences are not cut.",
            "mermaidNote": "chartType 'mermaid' draws config.diagram, written in Mermaid: flowchart, sequenceDiagram, erDiagram, gantt, stateDiagram-v2, mindmap, timeline and more. Use it for structure, such as a process, a data flow or tables and their relations; numbers belong in the other charts. Without placeholders it needs no SQL or connection. ${column} fills in values of the query: lines with a placeholder are written once per row, consecutive ones together as a block, and equal lines once (indent a line to repeat it within the group above it). Write ${name:id} where a box needs an id and \"${name}\" in quotes where text is shown; outside quotes an empty value leaves the line out. Note the dollar sign: {x} and {{x}} are shapes in Mermaid. Leave out colors and themes: palette and the DBX theme decide them. Links, clicks and HTML in a diagram do nothing. Every diagram is drawn as a test before it is saved: a mistake is refused with its line and nothing is saved, so correct it and call the tool again. Afterwards bitools_get_panel_status tells whether it was drawn with the real rows. Read bitools://skills/mermaid for examples.",
            "mixedNote": "chartType 'mixed' combines multiple series (bar/line/area) in one chart with dual Y-axis support. Use mixedConfig array where each series has: column (data column index), type ('bar'|'line'|'area'), axis ('primary'|'secondary'), plus optional: showLabels, smooth (line/area), opacity (area), barWidth (bar), color. The legend shows the column names, so give columns readable aliases. Primary axis on left, secondary on right — use dual axes when comparing metrics with different scales (e.g., volume vs rate). Common patterns: Budget vs Actual (bars) with trend (line), Volume (bars) + Rate (line on secondary axis), Cumulative (area) + Daily (line). Limit to 3-5 series to avoid clutter. Each series can have custom color or use palette."
        }));
    }
    if uri == LAYOUT_URI {
        return tool_value(&json!({
            "grid": { "columns": 12, "rowHeightPx": 56, "marginPx": 12, "maxHPerPanel": 12 },
            "rules": [
                "Make a new dashboard with one call to bitools_build_dashboard: it checks every panel first and saves all or nothing. Panels without x and y are placed in the next free spot. Use bitools_add_panel only to extend an existing dashboard.",
                "After building, call bitools_get_panel_status and fix panels that fail or are empty.",
                "Above about 15 panels, split the dashboard into tabs by question or reader. Put shared filters on every tab with tab '*'. A detail tab with a table goes well with drill on the KPIs. Panels are placed per tab, each starting at y 0.",
                "Plan x/y/w/h for every panel BEFORE calling add_panel; never leave it to chance.",
                "Keep x + w <= 12, w 1..12, h 1..12, y >= 0. Omitting layout creates overlapping panels.",
                "Filter panels show in one bar above the charts, not in the grid: they take no space, may overlap anything, and their y and x only set the order. Give every filter a short label, one filter per panel, and leave it out of the rows you plan.",
                "View mode compacts vertically, so gaps in y are wasted space — stack panels in reading order.",
                "Call set_panel_layout right after each add_panel to pin position and size.",
                "Do NOT call add_panel in parallel: concurrent writes to ui-storage.json corrupt the file. Call tools sequentially and verify with get_dashboard.",
                "Every chart reads through a BITools connection, which holds the DBX connection and the database: call bitools_get_settings and pass a name from biConnections as targetConnection. A DBX connection name or a database is refused.",
                "If none fits, create one with bitools_save_connection (name, dbxConnection = DBX connection name, database). To move a dashboard to another database, change the BITools connection, not the panels.",
                "Add a text panel as the first row to explain the dashboard: its purpose, data source, refresh cadence and how to read the filters. Use chartType 'text' with config.content and config.textStyle: note for the explanation, section for a title above a group of charts, callout for the one conclusion or warning a reader must not miss. Text panels need no SQL or connection; see textNote in bitools://chart-config. To show live numbers in text, give the panel a SQL and use {column_name} placeholders in the content — the first row's values fill them.",
                "To explain a process, a data flow or how tables relate, use chartType 'mermaid' (w=6 to 12, h=5 or more) instead of a long text; see bitools://skills/mermaid."
            ],
            "recipe": [
                { "row": 0, "panels": "1 full-width text panel (w=12, h=2) with the dashboard explanation" },
                { "row": "bar", "panels": "filters, dates first" },
                { "row": 2, "panels": "4 KPIs, w=3 each, h=3" },
                { "row": 5, "panels": "2 trend charts, w=6 each, h=5" },
                { "row": 10, "panels": "pie w=4 + bar w=8, h=5" },
                { "row": 15, "panels": "full-width table, w=12, h=6" },
                { "row": 21, "panels": "2 side-by-side tables, w=6 each, h=7" }
            ]
        }));
    }
    if uri == ANALYST_URI {
        return tool_text(include_str!("../skills/data-analyst.md"), false);
    }
    if uri == BUSINESS_URI {
        return tool_text(include_str!("../skills/business-analyst.md"), false);
    }
    if uri == MERMAID_URI {
        return tool_text(include_str!("../skills/mermaid.md"), false);
    }
    if let Some(id) = uri.strip_prefix(DASHBOARD_PREFIX) {
        let state = read_raw();
        let state = state.get("dashboard").unwrap_or(&state);
        if let Some(dashboard) = dashboards(state).iter().find(|item| item.get("id").and_then(Value::as_str) == Some(id)) {
            return tool_value(dashboard);
        }
        return tool_text(&format!("Dashboard not found: {id}"), true);
    }
    tool_text(&format!("Unknown resource URI: {uri}"), true)
}

fn prompt_entry(name: &str, description: &str, arguments: Value) -> Value {
    json!({
        "name": name,
        "description": description,
        "arguments": arguments
    })
}

pub fn list_prompts() -> Value {
    tool_value(&json!({ "prompts": [
        prompt_entry("dashboard-summary", "Summarize a saved dashboard and its panels.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true }
        ])),
        prompt_entry("panel-insight", "Analyze one panel and suggest improvements.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true },
            { "name": "panelId", "description": "Panel id", "required": true }
        ])),
        prompt_entry("build-dashboard", "Plan a new dashboard from a business question.", json!([
            { "name": "goal", "description": "Business question or goal", "required": true }
        ])),
        prompt_entry("analyze-data", "Answer a data question as a data analyst, with checked numbers.", json!([
            { "name": "question", "description": "The data question", "required": true }
        ])),
        prompt_entry("business-review", "Explain a dashboard's results as a business analyst and recommend actions.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true },
            { "name": "focus", "description": "Optional question or area to focus on", "required": false }
        ])),
        prompt_entry("check-dashboard", "Check whether a dashboard's numbers and charts can be trusted.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true }
        ])),
        prompt_entry("draft-metrics", "Draft the company's metric dictionary from the dashboards in use.", json!([])),
        prompt_entry("filter-guide", "Explain how to configure dashboard filters.", json!([])),
        prompt_entry("layout-guide", "Mandatory 12-column grid layout rules before building a dashboard.", json!([]))
    ] }))
}

fn fill(template: &str, arguments: &Map<String, Value>) -> String {
    let mut result = template.to_string();
    for (key, value) in arguments {
        let text = value.as_str().map(str::to_string).unwrap_or_else(|| value.to_string());
        result = result.replace(&format!("{{{{{key}}}}}"), &text);
    }
    result
}

pub fn get_prompt(args: &Value) -> Value {
    let name = match required_str(args, "name") {
        Ok(value) => value.to_string(),
        Err(error) => return tool_text(&error, true),
    };
    let arguments = args.get("arguments").and_then(Value::as_object).cloned().unwrap_or_default();
    let template = match name.as_str() {
        "dashboard-summary" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            format!(
                "Read the BITools resource bitools://dashboard/{id} and summarize: the dashboard goal, each panel's chart type and SQL, and any suspicious configuration. Compare each panel's targetConnection with biConnections in bitools_get_settings, and list the panels that are still linked directly to DBX (text and mermaid panels without placeholders need no connection); the user can move them with Convert on the Connections page. Point out charts whose palette differs from the rest. Suggest concrete improvements."
            )
        }
        "panel-insight" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            let panel = arguments.get("panelId").and_then(Value::as_str).unwrap_or("");
            format!(
                "In dashboard {id}, inspect panel {panel}. Explain what its SQL measures, whether the chart config fits the result columns, and propose a better chart type or filter. Check in bitools_get_settings that its targetConnection names a BITools connection; if not, the panel is still linked directly to DBX, and the user can move it with Convert on the Connections page. See bitools://chart-config for the config keys and palettes."
            )
        }
        "build-dashboard" => {
            let goal = arguments.get("goal").and_then(Value::as_str).unwrap_or("");
            format!(
                "Design a BITools dashboard for this goal: {goal}. FIRST read bitools://layout-guide and follow its 12-column recipe exactly, including a first-row text panel that explains the dashboard's purpose, data source, refresh cadence and filters. Read bitools://skills/business-analyst to choose the metrics and bitools://skills/data-analyst to write and check the SQL. Use the definitions in bitools://metrics and link each panel to its metric. List metrics and dimensions, then create everything with one call to bitools_build_dashboard; it checks all panels and saves nothing if one is wrong. Afterwards call bitools_get_panel_status and fix panels that fail or are empty. For later changes call bitools_add_panel or bitools_update_panel sequentially, never in parallel. Use read-only SQL, and bind every panel with targetConnection set to a BITools connection: pick one from bitools_get_settings, or create it with bitools_save_connection. Before setting any config, read bitools://chart-config: use one palette for the whole dashboard and leave the individual color keys out unless the user asks for specific colors."
            )
        }
        "analyze-data" => {
            let question = arguments.get("question").and_then(Value::as_str).unwrap_or("");
            format!(
                "Answer this data question: {question}. FIRST read bitools://skills/data-analyst and follow it: frame the question, learn the grain of the tables, write read-only SQL, run the checks, then report the answer with definitions and caveats. If the question asks why something moved or what to do, also read bitools://skills/business-analyst. Use the company's definitions in bitools://metrics. Pick the connection from bitools_get_settings. Do not create or change a dashboard unless the user asks for it."
            )
        }
        "business-review" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            let focus = arguments.get("focus").and_then(Value::as_str).filter(|text| !text.trim().is_empty())
                .map(|text| format!(" Focus on: {text}.")).unwrap_or_default();
            format!(
                "Review the results in BITools dashboard {id} for the business.{focus} FIRST read bitools://skills/business-analyst and bitools://skills/data-analyst, then bitools://metrics and bitools://dashboard/{id}. The resource holds SQL and config, not results: run the panels' SQL read-only on the connection that bitools_get_settings shows, with the saved filter values, or a filter's defaultValue when none is saved; a value such as @this_month means that period today. Explain what moved and which drivers explain it, and recommend at most five actions with their expected effect. Do not change the dashboard unless the user asks for it."
            )
        }
        "check-dashboard" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            format!(
                "Check whether BITools dashboard {id} can be trusted. FIRST read bitools://skills/data-analyst, then bitools://metrics, bitools://dashboard/{id} and bitools://chart-config. Call bitools_get_panel_status for errors, empty panels and cut-off rows. For each panel check the SQL (grain, joins, rates, NULLs, unfinished periods, row limit), whether the same metric is defined the same way in every panel and as in bitools://metrics, and whether the chart, title and number format fit. Run read-only queries to confirm a suspected error. List the problems by severity with the panel, the effect and the corrected SQL or config, and end with a verdict: ready to share, share with caveats, or needs revision. Do not change panels unless the user asks for it."
            )
        }
        "draft-metrics" => (
            "Draft the company's metric dictionary. Read bitools://metrics for what is already defined, then the dashboards from bitools_list_dashboards with bitools_get_dashboard. Collect the numbers they show, and for each one the formula, source and exclusions its SQL uses. Point out where dashboards calculate the same name differently. Propose a short list with name, definition in words, SQL, unit and whether lower is better; leave the target empty unless it is in the data. Ask the user to confirm or correct each one, and save only confirmed ones with bitools_save_metric. Then offer to link the panels through config.metric with bitools_update_panel."
        ).to_string(),
        "layout-guide" => (
            "Read bitools://layout-guide before creating any panels. Use its 12-column grid, set x/y/w/h for every panel with bitools_set_panel_layout, keep x + w <= 12, avoid gaps, and never call add_panel in parallel — sequential calls prevent ui-storage.json corruption. Put a chartType 'text' panel in the first row to explain what the dashboard shows, where the data comes from, how often it refreshes and how to use the filters; text panels need no SQL or connection. Every other panel needs targetConnection set to a BITools connection: pick one from bitools_get_settings, or create it with bitools_save_connection."
        ).to_string(),
        "filter-guide" => (
            "Explain BITools filter types (enum, multi_enum, date_range, number_range, text_contains). \
             Show how to set config.filters with key/column/type and how values are injected into panel SQL. \
             Mention defaultValue, including periods such as @this_month, and dependsOn, labelColumn and required for a detail page of one record (see detailNote in bitools://chart-config). Filter panels show in one bar above the charts; lists longer than 8 options get a search box by themselves."
        ).to_string(),
        _ => return tool_text(&format!("Unknown prompt: {name}"), true),
    };
    tool_value(&json!({
        "description": format!("BITools prompt: {name}"),
        "messages": [{
            "role": "user",
            "content": { "type": "text", "text": fill(&template, &arguments) }
        }]
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload(result: &Value) -> Value {
        let text = result.pointer("/content/0/text").and_then(Value::as_str).unwrap();
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn prompt_renders_arguments() {
        let mut arguments = Map::new();
        arguments.insert("dashboardId".to_string(), json!("d1"));
        let prompt = payload(&get_prompt(&json!({ "name": "dashboard-summary", "arguments": arguments })));
        let text = prompt.pointer("/messages/0/content/text").and_then(Value::as_str).unwrap_or("");
        assert!(text.contains("bitools://dashboard/d1"));
    }

    #[test]
    fn resources_include_static_and_dashboard_entries() {
        let resources = payload(&list_resources());
        let items = resources.pointer("/resources").and_then(Value::as_array).unwrap();
        assert!(items.iter().any(|item| item["uri"] == json!(SETTINGS_URI)));
        assert!(items.iter().any(|item| item["uri"] == json!(CONFIG_URI)));
        assert!(items.iter().any(|item| item["uri"] == json!(LAYOUT_URI)));
    }

    #[test]
    fn settings_resource_lists_connections() {
        assert!(payload(&read_resource(&json!({ "uri": SETTINGS_URI })))["biConnections"].is_array());
    }

    #[test]
    fn chart_config_lists_keys_for_every_chart_type() {
        let config = payload(&read_resource(&json!({ "uri": CONFIG_URI })));
        for chart_type in CHART_TYPES {
            assert!(config["chartConfig"][*chart_type].is_array(), "missing {chart_type}");
        }
        assert!(config["chartConfig"]["combo"].to_string().contains("barColumn"));
    }

    #[test]
    fn layout_guide_has_grid_rules_and_recipe() {
        let guide = payload(&read_resource(&json!({ "uri": LAYOUT_URI })));
        assert_eq!(guide["grid"]["columns"], json!(12));
        assert!(guide["rules"].as_array().unwrap().len() >= 5);
        assert!(guide["recipe"].as_array().unwrap().len() >= 5);
        assert!(guide.to_string().contains("text panel"));
    }

    #[test]
    fn prompts_cover_connections_and_palettes() {
        let text = |name: &str| {
            let arguments = json!({ "dashboardId": "d1", "panelId": "p1", "goal": "Sales" });
            payload(&get_prompt(&json!({ "name": name, "arguments": arguments })))
                .pointer("/messages/0/content/text").and_then(Value::as_str).unwrap().to_string()
        };
        for name in ["build-dashboard", "layout-guide", "dashboard-summary", "panel-insight"] {
            assert!(text(name).contains("bitools_get_settings"), "{name}");
        }
        for name in ["build-dashboard", "dashboard-summary", "panel-insight"] {
            assert!(text(name).contains("palette"), "{name}");
        }
        assert!(text("panel-insight").contains("inspect panel p1"));
    }

    #[test]
    fn skills_are_listed_and_readable() {
        let resources = payload(&list_resources());
        for uri in [ANALYST_URI, BUSINESS_URI, MERMAID_URI] {
            assert!(resources["resources"].as_array().unwrap().iter().any(|item| item["uri"] == json!(uri)), "{uri}");
            let result = read_resource(&json!({ "uri": uri }));
            assert_eq!(result["isError"], json!(false));
            let text = result.pointer("/content/0/text").and_then(Value::as_str).unwrap();
            assert!(text.starts_with("# Skill"));
            // Every resource and tool that a skill names must exist.
            for word in text.split(|c: char| c.is_whitespace() || "(),;`".contains(c)) {
                let word = word.trim_end_matches(['.', ':']);
                if word.starts_with("bitools://") {
                    assert_eq!(read_resource(&json!({ "uri": word }))["isError"], json!(false), "{word}");
                }
                if word.starts_with("bitools_") {
                    assert!(crate::tools::mcp_tools().to_string().contains(&format!("\"{word}\"")), "{word}");
                }
            }
        }
    }

    #[test]
    fn analysis_prompts_point_to_the_skills() {
        let text = |name: &str, arguments: Value| payload(&get_prompt(&json!({ "name": name, "arguments": arguments })))
            .pointer("/messages/0/content/text").and_then(Value::as_str).unwrap().to_string();
        assert!(text("analyze-data", json!({ "question": "Why did sales drop?" })).contains("Why did sales drop?"));
        assert!(text("business-review", json!({ "dashboardId": "d1", "focus": "margin" })).contains("Focus on: margin."));
        assert!(!text("business-review", json!({ "dashboardId": "d1" })).contains("Focus on"));
        for name in ["analyze-data", "business-review", "check-dashboard", "build-dashboard"] {
            assert!(text(name, json!({ "dashboardId": "d1" })).contains(ANALYST_URI), "{name}");
        }
    }

    #[test]
    fn build_dashboard_prompt_points_to_layout_guide() {
        let prompt = payload(&get_prompt(&json!({
            "name": "build-dashboard",
            "arguments": { "goal": "Sales overview" }
        })));
        let text = prompt.pointer("/messages/0/content/text").and_then(Value::as_str).unwrap_or("");
        assert!(text.contains("bitools://layout-guide"));
        assert!(text.contains("sequentially"));
        assert!(text.contains("bitools_save_connection"));
    }
}
