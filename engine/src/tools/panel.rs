use serde_json::{json, Map, Value};

use crate::core::diagram;
use crate::core::status::{fills_diagram, has_placeholders};
use crate::core::storage::{find_dashboard_mut, mutate_state, uid};
use crate::core::util::{arg_i64, optional_str, required_str, tool_text, tool_value};
use crate::tools::build::{dashboard_tabs, linked_config, tab_id};
use crate::tools::check::{check_config, check_sql, config_for_type};

pub const CHART_TYPES: &[&str] = &[
    "text", "kpi", "table", "bar", "line", "area", "pie",
    "combo", "scatter", "gauge", "funnel", "treemap", "waterfall",
    "heatmap", "histogram", "progress", "filter",
    "sunburst", "radar", "boxplot", "bullet", "sankey", "calendar",
    "wordcloud", "gantt", "packedbubble", "sparkline", "map", "mixed",
    "pareto", "candlestick", "cohort", "tree", "decomposition", "drivers", "network", "chord",
    "statetimeline", "parallel", "rose", "mermaid",
];

/// The SQL of a panel that was made without one.
const UNSET_SQL: &str = "SELECT 1 AS value";

pub const DEFAULT_DIAGRAM: &str = "flowchart LR\n  A[\"Order\"] --> B{\"Paid?\"}\n  B -->|Yes| C[\"Ship\"]\n  B -->|No| D[\"Remind\"]";

pub fn default_config(chart_type: &str) -> Value {
    match chart_type {
        "text" => json!({ "content": "New text", "textStyle": "note", "align": "left", "valign": "top", "titlePosition": "none" }),
        "kpi" => json!({ "column": 0, "agg": "sum", "padding": 4, "titlePosition": "top" }),
        "bar" => json!({ "xColumn": 0, "yColumn": 1, "yAgg": "sum", "barOrientation": "vertical", "padding": 4, "titlePosition": "top" }),
        "area" => json!({ "xColumn": 0, "yColumn": 1, "yAgg": "sum", "padding": 4, "titlePosition": "top" }),
        "line" => json!({ "xColumn": 0, "yColumn": 1, "yAgg": "sum", "lineFill": false, "padding": 4, "titlePosition": "top" }),
        "pie" => json!({ "xColumn": 0, "yColumn": 1, "pieMode": "donut", "donutThickness": 45, "padding": 4, "titlePosition": "top" }),
        "table" => json!({
            "columns": [], "tableMode": "plain", "tableScroll": "vertical",
            "pivotRowCol": 0, "pivotColCol": 1, "pivotValueCol": 2, "pivotAgg": "sum",
            "padding": 4, "titlePosition": "top",
        }),
        "filter" => json!({ "filters": [], "padding": 4, "titlePosition": "top" }),
        "combo" => json!({ "xColumn": 0, "barColumn": 1, "lineColumn": 2, "secondaryAxis": true, "padding": 4, "titlePosition": "top" }),
        "scatter" => json!({ "xColumn": 0, "yColumn": 1, "padding": 4, "titlePosition": "top" }),
        "gauge" => json!({ "valueColumn": 0, "min": 0, "max": 100, "padding": 4, "titlePosition": "top" }),
        "funnel" | "treemap" | "waterfall" => json!({ "xColumn": 0, "yColumn": 1, "padding": 4, "titlePosition": "top" }),
        "heatmap" => json!({ "xColumn": 0, "yColumn": 1, "valueColumn": 2, "padding": 4, "titlePosition": "top" }),
        "histogram" => json!({ "valueColumn": 0, "bins": 10, "padding": 4, "titlePosition": "top" }),
        "progress" => json!({ "valueColumn": 0, "targetColumn": 1, "max": 100, "padding": 4, "titlePosition": "top" }),
        "sunburst" => json!({ "levelColumns": [0, 1, 2], "padding": 4, "titlePosition": "top" }),
        "radar" => json!({ "radarColumns": [], "padding": 4, "titlePosition": "top" }),
        "boxplot" => json!({ "categoryColumn": 0, "yColumn": 1, "padding": 4, "titlePosition": "top" }),
        "bullet" => json!({ "categoryColumn": 0, "valueColumn": 1, "targetColumn": 2, "padding": 4, "titlePosition": "top" }),
        "sankey" => json!({ "sourceColumn": 0, "targetColumn": 1, "valueColumn": 2, "padding": 4, "titlePosition": "top" }),
        "calendar" => json!({ "xColumn": 0, "yColumn": 1, "calendarCellSize": 14, "padding": 4, "titlePosition": "top" }),
        "wordcloud" => json!({ "xColumn": 0, "yColumn": 1, "padding": 4, "titlePosition": "top" }),
        "gantt" => json!({ "categoryColumn": 0, "startColumn": 1, "endColumn": 2, "padding": 4, "titlePosition": "top" }),
        "packedbubble" => json!({ "xColumn": 0, "yColumn": 1, "sizeColumn": 2, "padding": 4, "titlePosition": "top" }),
        "sparkline" => json!({ "xColumn": 0, "yColumn": 1, "padding": 4, "titlePosition": "top" }),
        "map" => json!({ "mapType": "choropleth", "mapRegion": "indonesia", "padding": 4, "titlePosition": "top" }),
        "candlestick" => json!({ "xColumn": 0, "padding": 4, "titlePosition": "top" }),
        "pareto" => json!({ "xColumn": 0, "yColumn": 1, "yAgg": "sum", "padding": 4, "titlePosition": "top" }),
        "cohort" => json!({ "categoryColumn": 0, "periodColumn": 1, "valueColumn": 2, "padding": 4, "titlePosition": "top" }),
        "tree" => json!({ "nodeColumn": 0, "parentColumn": 1, "nameColumn": 2, "detailColumn": 3, "padding": 4, "titlePosition": "top" }),
        "decomposition" => json!({ "padding": 4, "titlePosition": "top" }),
        "drivers" => json!({ "valueColumn": 0, "padding": 4, "titlePosition": "top" }),
        "network" | "chord" => json!({ "sourceColumn": 0, "targetColumn": 1, "valueColumn": 2, "padding": 4, "titlePosition": "top" }),
        "statetimeline" => json!({ "categoryColumn": 0, "startColumn": 1, "stateColumn": 2, "endColumn": -1, "padding": 4, "titlePosition": "top" }),
        "parallel" => json!({ "xColumn": 0, "padding": 4, "titlePosition": "top" }),
        "rose" => json!({ "xColumn": 0, "yColumn": 1, "yAgg": "sum", "padding": 4, "titlePosition": "top" }),
        "mermaid" => json!({ "diagram": DEFAULT_DIAGRAM, "padding": 4, "titlePosition": "top" }),
        "mixed" => json!({
            "xColumn": 0,
            "mixedConfig": [
                { "column": 1, "type": "bar", "axis": "primary", "showLabels": false, "opacity": 1 },
                { "column": 2, "type": "line", "axis": "primary", "showLabels": false, "smooth": false, "opacity": 1 }
            ],
            "padding": 4,
            "titlePosition": "top"
        }),
        _ => json!({}),
    }
}

/// The defaults for a new panel. A text panel with only a heading level keeps the
/// look from before the text styles.
pub fn starting_config(chart_type: &str, given: Option<&Map<String, Value>>) -> Map<String, Value> {
    let mut config = default_config(chart_type).as_object().cloned().unwrap_or_default();
    if given.is_some_and(|given| given.contains_key("level") && !given.contains_key("textStyle")) { config.remove("textStyle"); }
    config
}

pub fn new_panel(chart_type: &str, title: &str, sql: Option<&str>, index: usize, target_connection: &str, config: Value) -> Value {
    json!({
        "id": uid("panel"),
        "chartType": chart_type,
        "title": title,
        "connectionId": "",
        "database": "",
        "targetConnection": target_connection,
        "sql": sql.unwrap_or(UNSET_SQL),
        "config": config,
        "x": 0,
        "y": index * 4,
        "w": 6,
        "h": 4
    })
}

/// Text and diagrams show what was written, without a query or a connection, unless they have placeholders.
pub fn is_written(chart_type: &str) -> bool {
    ["text", "mermaid"].contains(&chart_type)
}

/// Why a text or diagram needs a query: it has placeholders to fill.
pub fn needs_sql(chart_type: &str, config: Option<&Map<String, Value>>) -> Option<&'static str> {
    let has = |key: &str, test: fn(&str) -> bool| config.and_then(|config| config.get(key)).and_then(Value::as_str).is_some_and(test);
    match chart_type {
        "text" if has("content", has_placeholders) => Some("sql is missing: the {column} placeholders in content are filled by the first row of a query."),
        "mermaid" if has("diagram", fills_diagram) => Some("sql is missing: the ${column} placeholders in diagram are filled by the rows of a query."),
        _ => None,
    }
}

/// What is wrong with a diagram that is about to be saved, so that nobody gets to see a broken one.
pub fn check_diagram(chart_type: &str, config: Option<&Map<String, Value>>, sql: Option<&str>) -> Vec<String> {
    let Some(text) = config.filter(|_| chart_type == "mermaid").and_then(|config| config.get("diagram")).and_then(Value::as_str) else { return Vec::new() };
    let mistake = diagram::problem(text).map(|problem| format!("config.diagram cannot be drawn. {problem}\nSee bitools://skills/mermaid."));
    mistake.into_iter().chain(sql.and_then(|sql| diagram::missing_columns(text, sql))).collect()
}

pub fn add_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let chart_type = match required_str(args, "chartType") {
        Ok(value) if CHART_TYPES.contains(&value) => value.to_string(),
        Ok(value) => return tool_text(&format!("Unsupported chart type: {value}"), true),
        Err(error) => return tool_text(&error, true),
    };
    let title = optional_str(args, "title").unwrap_or("New panel").to_string();
    let sql = optional_str(args, "sql").map(str::to_string);
    let patch = args.get("config").and_then(Value::as_object);
    let mut problems = patch.map(|patch| check_config(&chart_type, patch, None)).unwrap_or_default();
    match sql.as_deref() {
        Some(sql) => problems.extend(check_sql(sql).err()),
        None if !is_written(&chart_type) && chart_type != "filter" => problems.push("sql is missing.".into()),
        _ => {}
    }
    if chart_type == "filter" && patch.and_then(|patch| patch.get("filters")).and_then(Value::as_array).is_none_or(Vec::is_empty) {
        problems.push("a filter panel needs config.filters.".into());
    }
    let live = needs_sql(&chart_type, patch);
    if sql.is_none() { problems.extend(live.map(str::to_string)); }
    problems.extend(check_diagram(&chart_type, patch, sql.as_deref()));
    if !problems.is_empty() { return tool_text(&format!("Nothing was saved. {}", problems.join(" ")), true); }
    let mut config = starting_config(&chart_type, patch);
    for (key, value) in patch.into_iter().flatten().filter(|(_, value)| !value.is_null()) { config.insert(key.clone(), value.clone()); }
    match mutate_state(|state| {
        let config = Value::Object(linked_config(state, &dashboard_id, &config)?);
        let target = bi_connection(state, args)?;
        if target.is_none() && (!is_written(&chart_type) || live.is_some()) {
            return Err("Missing targetConnection: the name of a BITools connection. See bitools_get_settings, or create one with bitools_save_connection.".to_string());
        }
        let target = target.unwrap_or_default();
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let index = dashboard.get("panels").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
        let mut panel = new_panel(&chart_type, &title, sql.as_deref(), index, &target, config);
        set_tab(&mut panel, dashboard, args)?;
        dashboard["panels"].as_array_mut().expect("panels array").push(panel.clone());
        Ok(panel)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

/// Charts reach a database only through a BITools connection, which holds the
/// DBX connection and the database. connectionId is ignored: DBX fills it with
/// the plugin's own connection.
pub fn bi_connection(state: &Value, args: &Value) -> Result<Option<String>, String> {
    if optional_str(args, "database").is_some() {
        return Err("The database belongs to the BITools connection. Set it with bitools_save_connection.".to_string());
    }
    let Some(target) = optional_str(args, "targetConnection") else { return Ok(None) };
    let names: Vec<&str> = state.get("biConnections").and_then(Value::as_array).into_iter().flatten()
        .filter_map(|item| item.get("name").and_then(Value::as_str)).collect();
    match names.iter().find(|name| name.to_lowercase() == target.to_lowercase()) {
        Some(name) => Ok(Some(name.to_string())),
        None => Err(format!(
            "No BITools connection is named {target}. Available: {}. Create one with bitools_save_connection.",
            if names.is_empty() { "none".to_string() } else { names.join(", ") }
        )),
    }
}

/// Puts a panel on the tab that `tab` names by title or id; "*" shows it on every tab.
fn set_tab(panel: &mut Value, dashboard: &Value, args: &Value) -> Result<(), String> {
    let Some(wanted) = optional_str(args, "tab") else { return Ok(()) };
    let tabs = dashboard_tabs(dashboard);
    match tab_id(tabs, wanted).filter(|_| !tabs.is_empty()) {
        Some(id) => { panel["tabId"] = json!(id); Ok(()) }
        None => Err(format!("This dashboard has no tab {wanted}. Set its tabs with bitools_set_tabs.")),
    }
}

/// A copy with its own id, below the other panels.
fn copy_panel(panels: &[Value], id: &str, title: Option<&str>) -> Option<Value> {
    let mut copy = panels.iter().find(|panel| panel["id"] == json!(id))?.clone();
    let bottom = panels.iter().map(|panel| panel["y"].as_i64().unwrap_or(0) + panel["h"].as_i64().unwrap_or(4)).max().unwrap_or(0);
    let own = copy["title"].as_str().unwrap_or("");
    copy["title"] = json!(title.map(str::to_string).unwrap_or_else(|| if own.is_empty() { String::new() } else { format!("{own} (copy)") }));
    copy["id"] = json!(uid("panel"));
    copy["x"] = json!(0);
    copy["y"] = json!(bottom);
    Some(copy)
}

pub fn duplicate_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let Some(copy) = copy_panel(panels, &panel_id, optional_str(args, "title")) else { return Err(format!("Panel not found: {panel_id}")) };
        panels.push(copy.clone());
        Ok(copy)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn rebind(panel: &mut Value, target: Option<String>) {
    if let Some(name) = target {
        panel["targetConnection"] = json!(name);
        panel["connectionId"] = json!("");
        panel["database"] = json!("");
    }
}

pub fn update_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let target = bi_connection(state, args)?;
        let config = args.get("config").and_then(Value::as_object).map(|config| linked_config(state, &dashboard_id, config)).transpose()?;
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let tabs = json!({ "tabs": dashboard_tabs(dashboard) });
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let Some(panel) = panels.iter_mut().find(|panel| panel.get("id").and_then(Value::as_str) == Some(panel_id.as_str())) else {
            return Err(format!("Panel not found: {panel_id}"));
        };
        set_tab(panel, &tabs, args)?;
        if let Some(title) = optional_str(args, "title") { panel["title"] = json!(title); }
        let chart_type = optional_str(args, "chartType").or(panel["chartType"].as_str()).unwrap_or("").to_string();
        if !CHART_TYPES.contains(&chart_type.as_str()) { return Err(format!("Unsupported chart type: {chart_type}")); }
        let mut problems = args.get("config").and_then(Value::as_object).map(|given| check_config(&chart_type, given, panel.get("config"))).unwrap_or_default();
        if let Some(sql) = optional_str(args, "sql") {
            if panel["sql"] != json!(sql) { problems.extend(check_sql(sql).err()); }
            panel["sql"] = json!(sql);
        }
        // A new query can lack a column that the diagram uses, so either change checks both.
        let given = args.get("config").and_then(Value::as_object);
        let diagram = given.and_then(|config| config.get("diagram")).or_else(|| panel.pointer("/config/diagram")).cloned();
        if chart_type == "mermaid" && ["sql", "chartType"].iter().any(|key| args.get(*key).is_some()) || given.is_some_and(|config| config.contains_key("diagram")) {
            let written = json!({ "diagram": diagram });
            let needs = needs_sql(&chart_type, written.as_object());
            let sql = panel["sql"].as_str().filter(|sql| ![UNSET_SQL, ""].contains(&sql.trim()));
            if sql.is_none() { problems.extend(needs.map(str::to_string)); }
            problems.extend(check_diagram(&chart_type, written.as_object(), sql));
            if needs.is_some() && target.is_none() && panel["targetConnection"].as_str().unwrap_or("").is_empty() && panel["connectionId"].as_str().unwrap_or("").is_empty() {
                problems.push("targetConnection is missing: the placeholders in the diagram need a query. See bitools_get_settings.".into());
            }
        }
        if !problems.is_empty() { return Err(format!("Nothing was saved. {}", problems.join(" "))); }
        rebind(panel, target.clone());
        if panel["chartType"] != json!(chart_type) {
            panel["config"] = config_for_type(&chart_type, &panel["config"], starting_config(&chart_type, None));
            panel["chartType"] = json!(chart_type);
        }
        if let Some(config) = &config {
            if !panel.get("config").and_then(Value::as_object).is_some() { panel["config"] = json!({}); }
            let target = panel["config"].as_object_mut().expect("config object");
            for (key, value) in config {
                // null puts an option back to its default.
                if value.is_null() { target.remove(key); } else { target.insert(key.clone(), value.clone()); }
            }
        }
        Ok(panel.clone())
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn delete_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let before = panels.len();
        panels.retain(|panel| panel.get("id").and_then(Value::as_str) != Some(panel_id.as_str()));
        if panels.len() == before { Err(format!("Panel not found: {panel_id}")) } else { Ok(json!({ "deleted": panel_id })) }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn set_panel_layout(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let mut layout = Vec::new();
    for (key, min, max) in [("x", 0, 11), ("y", 0, 1000), ("w", 1, 12), ("h", 1, 40)] {
        match arg_i64(args, key, min, max) {
            Ok(value) => layout.push((key, value)),
            Err(error) => return tool_text(&error, true),
        }
    }
    match mutate_state(|state| {
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let Some(panel) = panels.iter_mut().find(|panel| panel.get("id").and_then(Value::as_str) == Some(panel_id.as_str())) else {
            return Err(format!("Panel not found: {panel_id}"));
        };
        for (key, value) in layout { panel[key] = json!(value); }
        Ok(panel.clone())
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn reorder_panels(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let Some(ids_value) = args.get("panelIds").and_then(Value::as_array) else {
        return tool_text("Missing or invalid argument: panelIds", true);
    };
    let ids: Vec<String> = ids_value.iter().filter_map(|id| id.as_str().map(str::to_string)).collect();
    match mutate_state(|state| {
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        if ids.len() != panels.len() {
            return Err("panelIds must contain every panel exactly once".to_string());
        }
        let mut by_id: std::collections::HashMap<String, Value> = panels
            .iter()
            .filter_map(|panel| panel.get("id").and_then(Value::as_str).map(|id| (id.to_string(), panel.clone())))
            .collect();
        let mut ordered = Vec::with_capacity(panels.len());
        for id in &ids {
            let Some(panel) = by_id.remove(id) else { return Err(format!("Unknown panel id: {id}")); };
            ordered.push(panel);
        }
        *panels = ordered;
        Ok(json!({ "reordered": ids.len() }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_placeholders_make_a_diagram_or_text_need_sql() {
        let needs = |chart_type: &str, config: Value| needs_sql(chart_type, config.as_object()).is_some();
        assert!(!needs("mermaid", json!({ "diagram": "flowchart LR\n a{x} --> b{{y}}" })));
        assert!(needs("mermaid", json!({ "diagram": "flowchart LR\n a[\"${name}\"]" })));
        assert!(!needs("mermaid", json!({})));
        assert!(needs("text", json!({ "content": "Total {total}" })));
        assert!(!needs("bar", json!({ "content": "{x}" })));
        assert!(!needs_sql("mermaid", default_config("mermaid").as_object()).is_some());
    }

    #[test]
    fn charts_only_use_bitools_connections() {
        let state = json!({ "biConnections": [{ "name": "Sales data" }] });
        let find = |args: Value| bi_connection(&state, &args);
        assert_eq!(find(json!({ "targetConnection": "sales DATA" })), Ok(Some("Sales data".to_string())));
        assert_eq!(find(json!({ "connectionId": "plugin" })), Ok(None));
        assert!(find(json!({ "targetConnection": "Warehouse" })).unwrap_err().contains("Available: Sales data"));
        assert!(find(json!({ "targetConnection": "Sales data", "database": "hr" })).is_err());
    }

    #[test]
    fn a_copy_is_placed_below_and_tabs_go_by_title() {
        let panels = [json!({ "id": "a", "title": "Sales", "y": 0, "h": 4, "config": { "agg": "sum" } }), json!({ "id": "b", "title": "", "y": 4, "h": 5 })];
        let copy = copy_panel(&panels, "a", None).unwrap();
        assert_eq!((&copy["title"], &copy["y"], &copy["config"]), (&json!("Sales (copy)"), &json!(9), &panels[0]["config"]));
        assert_ne!(copy["id"], json!("a"));
        assert_eq!(copy_panel(&panels, "b", Some("Mine")).unwrap()["title"], json!("Mine"));
        assert!(copy_panel(&panels, "c", None).is_none());
        let dashboard = json!({ "tabs": [{ "id": "t1", "title": "Detail" }] });
        let mut panel = json!({});
        set_tab(&mut panel, &dashboard, &json!({ "tab": "detail" })).unwrap();
        assert_eq!(panel["tabId"], json!("t1"));
        assert!(set_tab(&mut panel, &dashboard, &json!({ "tab": "Other" })).is_err());
        assert!(set_tab(&mut panel, &json!({}), &json!({ "tab": "*" })).is_err());
    }

    #[test]
    fn updates_only_rebind_a_panel_when_asked() {
        let old = json!({ "connectionId": "mine", "targetConnection": "", "database": "hr" });
        let mut panel = old.clone();
        rebind(&mut panel, None);
        assert_eq!(panel, old);
        rebind(&mut panel, Some("Sales data".to_string()));
        assert_eq!(panel, json!({ "connectionId": "", "targetConnection": "Sales data", "database": "" }));
    }

    #[test]
    fn defaults_match_workbench_chart_config() {
        let table = default_config("table");
        assert_eq!(table["tableMode"], json!("plain"));
        assert_eq!(table["pivotAgg"], json!("sum"));
        assert_eq!(default_config("text")["content"], json!("New text"));
        let given = |value: Value| starting_config("text", value.as_object()).get("textStyle").cloned();
        assert_eq!(given(json!({ "content": "a" })), Some(json!("note")));
        assert_eq!(given(json!({ "level": "h2" })), None);
        assert_eq!(given(json!({ "level": "h2", "textStyle": "callout" })), Some(json!("note")));
        assert_eq!(default_config("filter")["filters"], json!([]));
        assert!(default_config("line").get("lineFill").is_some());
        assert!(default_config("bar").get("titlePosition").is_some());
        assert_eq!(default_config("combo")["secondaryAxis"], json!(true));
        assert_eq!(default_config("heatmap")["valueColumn"], json!(2));
        assert_eq!(default_config("progress")["targetColumn"], json!(1));
    }
}
