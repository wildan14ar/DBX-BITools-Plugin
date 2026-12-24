use serde_json::{json, Map, Value};

use crate::core::storage::{dashboards, read_raw};
use crate::core::util::{required_str, tool_text, tool_value};
use crate::tools::panel::CHART_TYPES;
use crate::tools::settings::get_settings;

const SETTINGS_URI: &str = "bitools://settings";
const CONFIG_URI: &str = "bitools://chart-config";
const LAYOUT_URI: &str = "bitools://layout-guide";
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
    if uri == CONFIG_URI {
        let catalog = chart_catalog();
        return tool_value(&json!({
            "chartTypes": CHART_TYPES,
            "commonConfig": catalog["commonConfig"],
            "chartConfig": catalog["chartConfig"],
            "columnNote": "Every *Column and pivot*Col key is a zero-based index into the SQL result columns.",
            "thresholdNote": "thresholds: [{ value, color }] with value 0..1; each color applies up to its value.",
            "palettes": ["blue", "orange", "teal", "violet", "green", "pink", "red", "classic"],
            "colorNote": "palette picks one of palettes (default blue); use the same one across a dashboard. Leave out colors, colorRange, barColor, lineColor and thresholds unless the user asks for specific ones: the defaults follow the DBX light or dark theme and stay distinct for color-blind readers.",
            "filterTypes": ["enum", "multi_enum", "date_range", "number_range", "text_contains"],
            "filterConfig": ["key", "label", "column", "type", "options", "defaultValue", "searchable", "dependsOn"],
            "filterNote": "multi_enum values are 'a,b', or a JSON array string when a value contains a comma. Ranges store <key>_from and <key>_to; their defaultValue is 'from..to'. Quote column names that contain spaces.",
            "numberNote": "format: { style: number|currency|percent|ratio, currency: 'IDR', decimals, compact, locale: 'id-ID' }. percent shows 25 as 25%, ratio shows 0.25 as 25%, compact shortens 1200000. Use the same locale in every panel. Tables set it per column: columnFormats: { '2': { style: 'currency' } }. lineFormat is the format of a combo chart's line.",
            "kpiNote": "agg can also be 'last'. compare: previous_row (last row against the row before it), previous_column or target_column (compareColumn holds the other value). compareLabel names it, such as 'vs last month'; lowerIsBetter flips the color. sparkline draws the value column row by row, so return rows from old to new.",
            "tableNote": "colorRules: [{ column, op: <|<=|>|>=|=|!=, value or compareColumn, color: good|warning|critical }]; the first matching rule colors the cell.",
            "clickNote": "Clicking a category or table cell sets the dashboard filter whose key or column has the same name as the result column. clickFilter names another filter key; 'none' turns it off.",
            "rowsNote": "maxRows (default 1000, at most 5000) is how many rows a query may return. Rows beyond it are missing from every total, so aggregate in SQL instead of loading raw rows.",
            "textNote": "chartType 'text' renders config.content only; it needs no SQL, connection or database. Use it for dashboard descriptions and instructions."
        }));
    }
    if uri == LAYOUT_URI {
        return tool_value(&json!({
            "grid": { "columns": 12, "rowHeightPx": 56, "marginPx": 12, "maxHPerPanel": 12 },
            "rules": [
                "Plan x/y/w/h for every panel BEFORE calling add_panel; never leave it to chance.",
                "Keep x + w <= 12, w 1..12, h 1..12, y >= 0. Omitting layout creates overlapping panels.",
                "View mode compacts vertically, so gaps in y are wasted space — stack panels in reading order.",
                "Call set_panel_layout right after each add_panel to pin position and size.",
                "Do NOT call add_panel in parallel: concurrent writes to ui-storage.json corrupt the file. Call tools sequentially and verify with get_dashboard.",
                "Every chart reads through a BITools connection, which holds the DBX connection and the database: call bitools_get_settings and pass a name from biConnections as targetConnection. A DBX connection name or a database is refused.",
                "If none fits, create one with bitools_save_connection (name, dbxConnection = DBX connection name, database). To move a dashboard to another database, change the BITools connection, not the panels.",
                "Add a text panel as the first row to explain the dashboard: its purpose, data source, refresh cadence and how to read the filters. Use chartType 'text' with config.content, config.level (p/h1..h6), config.align and config.valign. Text panels need no SQL or connection."
            ],
            "recipe": [
                { "row": 0, "panels": "1 full-width text panel (w=12, h=2) with the dashboard explanation" },
                { "row": 2, "panels": "3 filters, w=4 each, h=2" },
                { "row": 4, "panels": "4 KPIs, w=3 each, h=3" },
                { "row": 7, "panels": "2 trend charts, w=6 each, h=5" },
                { "row": 12, "panels": "pie w=4 + bar w=8, h=5" },
                { "row": 17, "panels": "full-width table, w=12, h=6" },
                { "row": 23, "panels": "2 side-by-side tables, w=6 each, h=7" }
            ]
        }));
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
                "Read the BITools resource bitools://dashboard/{id} and summarize: the dashboard goal, each panel's chart type and SQL, and any suspicious configuration. Compare each panel's targetConnection with biConnections in bitools_get_settings, and list the panels that are still linked directly to DBX (text panels need no connection); the user can move them with Convert on the Connections page. Point out charts whose palette differs from the rest. Suggest concrete improvements."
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
                "Design a BITools dashboard for this goal: {goal}. FIRST read bitools://layout-guide and follow its 12-column recipe exactly, including a first-row text panel that explains the dashboard's purpose, data source, refresh cadence and filters. List metrics and dimensions, then call bitools_create_dashboard and bitools_add_panel sequentially (never in parallel) and pin every panel with bitools_set_panel_layout. Use read-only SQL, and bind every panel with targetConnection set to a BITools connection: pick one from bitools_get_settings, or create it with bitools_save_connection. Before setting any config, read bitools://chart-config: use one palette for the whole dashboard and leave the individual color keys out unless the user asks for specific colors."
            )
        }
        "layout-guide" => (
            "Read bitools://layout-guide before creating any panels. Use its 12-column grid, set x/y/w/h for every panel with bitools_set_panel_layout, keep x + w <= 12, avoid gaps, and never call add_panel in parallel — sequential calls prevent ui-storage.json corruption. Put a chartType 'text' panel in the first row to explain what the dashboard shows, where the data comes from, how often it refreshes and how to use the filters; text panels need no SQL or connection. Every other panel needs targetConnection set to a BITools connection: pick one from bitools_get_settings, or create it with bitools_save_connection."
        ).to_string(),
        "filter-guide" => (
            "Explain BITools filter types (enum, multi_enum, date_range, number_range, text_contains). \
             Show how to set config.filters with key/column/type and how values are injected into panel SQL. \
             Mention defaultValue, searchable and dependsOn."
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
