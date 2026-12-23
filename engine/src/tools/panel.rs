use serde_json::{json, Value};

use crate::core::storage::{find_dashboard_mut, mutate_state, uid};
use crate::core::util::{arg_i64, optional_str, required_str, tool_text, tool_value};

pub const CHART_TYPES: &[&str] = &[
    "text", "kpi", "table", "bar", "line", "area", "pie",
    "combo", "scatter", "gauge", "funnel", "treemap", "waterfall",
    "heatmap", "histogram", "progress", "filter",
];

fn default_config(chart_type: &str) -> Value {
    match chart_type {
        "text" => json!({ "content": "New text", "level": "p", "align": "left", "valign": "top", "titlePosition": "none" }),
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
        _ => json!({}),
    }
}

fn new_panel(chart_type: &str, title: &str, sql: Option<&str>, index: usize, target_connection: &str, config: Value) -> Value {
    json!({
        "id": uid("panel"),
        "chartType": chart_type,
        "title": title,
        "connectionId": "",
        "database": "",
        "targetConnection": target_connection,
        "sql": sql.unwrap_or("SELECT 1 AS value"),
        "config": config,
        "x": 0,
        "y": index * 4,
        "w": 6,
        "h": 4
    })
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
    let mut config = default_config(&chart_type);
    if let Some(patch) = args.get("config").and_then(Value::as_object) {
        let target = config.as_object_mut().expect("config object");
        for (key, value) in patch { target.insert(key.clone(), value.clone()); }
    }
    match mutate_state(|state| {
        let target = bi_connection(state, args)?;
        if target.is_none() && chart_type != "text" {
            return Err("Missing targetConnection: the name of a BITools connection. See bitools_get_settings, or create one with bitools_save_connection.".to_string());
        }
        let target = target.unwrap_or_default();
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let index = dashboard.get("panels").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
        let panel = new_panel(&chart_type, &title, sql.as_deref(), index, &target, config.clone());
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
fn bi_connection(state: &Value, args: &Value) -> Result<Option<String>, String> {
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
        let Some(dashboard) = find_dashboard_mut(state, &dashboard_id) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let Some(panel) = panels.iter_mut().find(|panel| panel.get("id").and_then(Value::as_str) == Some(panel_id.as_str())) else {
            return Err(format!("Panel not found: {panel_id}"));
        };
        if let Some(title) = optional_str(args, "title") { panel["title"] = json!(title); }
        if let Some(sql) = optional_str(args, "sql") { panel["sql"] = json!(sql); }
        rebind(panel, target.clone());
        if let Some(chart_type) = optional_str(args, "chartType") {
            if !CHART_TYPES.contains(&chart_type) { return Err(format!("Unsupported chart type: {chart_type}")); }
            if panel["chartType"] != json!(chart_type) {
                // These keys mean something else in another chart type.
                if let Some(config) = panel.get_mut("config").and_then(Value::as_object_mut) {
                    for key in ["min", "max", "thresholds", "colorRange"] { config.remove(key); }
                }
            }
            panel["chartType"] = json!(chart_type);
        }
        if let Some(config) = args.get("config").and_then(Value::as_object) {
            if !panel.get("config").and_then(Value::as_object).is_some() { panel["config"] = json!({}); }
            let target = panel["config"].as_object_mut().expect("config object");
            for (key, value) in config { target.insert(key.clone(), value.clone()); }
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
    fn charts_only_use_bitools_connections() {
        let state = json!({ "biConnections": [{ "name": "Sales data" }] });
        let find = |args: Value| bi_connection(&state, &args);
        assert_eq!(find(json!({ "targetConnection": "sales DATA" })), Ok(Some("Sales data".to_string())));
        assert_eq!(find(json!({ "connectionId": "plugin" })), Ok(None));
        assert!(find(json!({ "targetConnection": "Warehouse" })).unwrap_err().contains("Available: Sales data"));
        assert!(find(json!({ "targetConnection": "Sales data", "database": "hr" })).is_err());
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
        assert_eq!(default_config("filter")["filters"], json!([]));
        assert!(default_config("line").get("lineFill").is_some());
        assert!(default_config("bar").get("titlePosition").is_some());
        assert_eq!(default_config("combo")["secondaryAxis"], json!(true));
        assert_eq!(default_config("heatmap")["valueColumn"], json!(2));
        assert_eq!(default_config("progress")["targetColumn"], json!(1));
    }
}
