use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{json, Value};

static SEQUENCE: AtomicU64 = AtomicU64::new(0);
const CHART_TYPES: &[&str] = &["text", "kpi", "table", "bar", "line", "area", "pie", "filter"];

#[derive(Default)]
struct Plugin {
    connections: Mutex<HashSet<String>>,
}

impl PluginHandler for Plugin {
    fn handle(
        &self,
        _context: RequestContext,
        method: &str,
        params: Value,
        _emitter: &PluginEmitter,
    ) -> Result<Value, PluginError> {
        match method {
            "connection/test" => Ok(json!({
                "success": true,
                "message": "DBX BI sidecar is ready."
            })),
            "connection/connect" => {
                let id = connection_id(&params)?;
                self.connections
                    .lock()
                    .map_err(|_| PluginError::new(-32000, "Connection registry is poisoned"))?
                    .insert(id.to_string());
                Ok(json!({ "success": true }))
            }
            "connection/disconnect" => {
                let id = connection_id(&params)?;
                self.connections
                    .lock()
                    .map_err(|_| PluginError::new(-32000, "Connection registry is poisoned"))?
                    .remove(id);
                Ok(json!({ "success": true }))
            }
            "mcp/tools" => Ok(mcp_tools()),
            "mcp/call" => Ok(self.call_tool(&params)),
            _ => Err(PluginError::method_not_found(method)),
        }
    }
}

fn mcp_tools() -> Value {
    let read = |name: &str, description: &str, properties: Value, required: Value| {
        json!({
            "name": name,
            "description": description,
            "inputSchema": { "type": "object", "properties": properties, "required": required },
            "annotations": { "readOnlyHint": true }
        })
    };
    let write = |name: &str, description: &str, properties: Value, required: Value| {
        json!({
            "name": name,
            "description": description,
            "inputSchema": { "type": "object", "properties": properties, "required": required }
        })
    };

    json!({
        "tools": [
            read("dbx_bi_ping", "Check that the DBX BI MCP sidecar is available.", json!({}), json!([])),
            read("dbx_bi_connection_info", "Describe the DBX connection bound to this AI conversation.",
                json!({ "connectionId": { "type": "string" } }), json!(["connectionId"])),
            read("dbx_bi_list_dashboards", "List saved dashboard titles and panel counts.", json!({}), json!([])),
            read("dbx_bi_get_dashboard", "Get one dashboard with its panels and chart config.",
                json!({ "dashboardId": { "type": "string" } }), json!(["dashboardId"])),
            write("dbx_bi_create_dashboard", "Create an empty dashboard.",
                json!({ "title": { "type": "string" }, "folderId": { "type": "string" } }), json!(["title"])),
            write("dbx_bi_rename_dashboard", "Rename a dashboard.",
                json!({ "dashboardId": { "type": "string" }, "title": { "type": "string" } }), json!(["dashboardId", "title"])),
            write("dbx_bi_delete_dashboard", "Delete a dashboard and all its panels.",
                json!({ "dashboardId": { "type": "string" } }), json!(["dashboardId"])),
            write("dbx_bi_add_panel", "Add a chart panel to a dashboard.",
                json!({
                    "dashboardId": { "type": "string" },
                    "chartType": { "type": "string", "enum": CHART_TYPES },
                    "title": { "type": "string" },
                    "sql": { "type": "string" }
                }), json!(["dashboardId", "chartType"])),
            write("dbx_bi_update_panel", "Update a panel title, SQL, chart type or config.",
                json!({
                    "dashboardId": { "type": "string" },
                    "panelId": { "type": "string" },
                    "title": { "type": "string" },
                    "sql": { "type": "string" },
                    "chartType": { "type": "string", "enum": CHART_TYPES },
                    "config": { "type": "object" }
                }), json!(["dashboardId", "panelId"])),
            write("dbx_bi_delete_panel", "Delete one chart panel from a dashboard.",
                json!({ "dashboardId": { "type": "string" }, "panelId": { "type": "string" } }),
                json!(["dashboardId", "panelId"])),
            write("dbx_bi_set_panel_layout", "Set a panel position and size on the 12-column grid.",
                json!({
                    "dashboardId": { "type": "string" },
                    "panelId": { "type": "string" },
                    "x": { "type": "integer" }, "y": { "type": "integer" },
                    "w": { "type": "integer" }, "h": { "type": "integer" }
                }), json!(["dashboardId", "panelId", "x", "y", "w", "h"])),
            write("dbx_bi_reorder_panels", "Reorder panels with an explicit list of panel ids.",
                json!({ "dashboardId": { "type": "string" }, "panelIds": { "type": "array", "items": { "type": "string" } } }),
                json!(["dashboardId", "panelIds"])),
            read("dbx_bi_list_folders", "List saved folders with their parent ids.", json!({}), json!([])),
            write("dbx_bi_create_folder", "Create a folder at the root or inside another folder.",
                json!({ "name": { "type": "string" }, "parentId": { "type": "string" } }), json!(["name"])),
            write("dbx_bi_rename_folder", "Rename a folder.",
                json!({ "folderId": { "type": "string" }, "name": { "type": "string" } }), json!(["folderId", "name"])),
            write("dbx_bi_delete_folder", "Delete a folder and move its children to its parent.",
                json!({ "folderId": { "type": "string" } }), json!(["folderId"])),
            write("dbx_bi_move_dashboard", "Move a dashboard to a folder or the root.",
                json!({ "dashboardId": { "type": "string" }, "folderId": { "type": "string" } }), json!(["dashboardId"])),
            read("dbx_bi_get_settings", "Read filter values, refresh interval and collapsed folders.", json!({}), json!([])),
            write("dbx_bi_set_filter_value", "Set one dashboard filter value.",
                json!({ "key": { "type": "string" }, "value": { "type": "string" } }), json!(["key", "value"])),
            write("dbx_bi_set_refresh_interval", "Set the dashboard auto-refresh interval in milliseconds.",
                json!({ "intervalMs": { "type": "integer", "enum": [5000, 10000, 30000, 60000] } }), json!(["intervalMs"])),
            write("dbx_bi_set_folder_collapsed", "Expand or collapse a folder in the sidebar.",
                json!({ "folderId": { "type": "string" }, "collapsed": { "type": "boolean" } }),
                json!(["folderId", "collapsed"]))
        ]
    })
}

impl Plugin {
    fn call_tool(&self, params: &Value) -> Value {
        let tool = params.get("tool").and_then(Value::as_str).unwrap_or("");
        let arguments = params.get("arguments").cloned().unwrap_or_else(|| json!({}));
        let connection = params
            .pointer("/lifecycle/connection")
            .cloned()
            .unwrap_or_else(|| json!({}));

        match tool {
            "dbx_bi_ping" => tool_text("DBX BI MCP sidecar is ready.", false),
            "dbx_bi_connection_info" => {
                let id = connection.get("id").and_then(Value::as_str).unwrap_or("unknown");
                let name = connection.get("name").and_then(Value::as_str).unwrap_or("unknown");
                tool_text(&format!("Connection {name} ({id}) is bound to this AI conversation."), false)
            }
            "dbx_bi_list_dashboards" => list_dashboards(),
            "dbx_bi_get_dashboard" => match required_str(&arguments, "dashboardId") {
                Ok(id) => get_dashboard(id),
                Err(error) => tool_text(&error, true),
            },
            "dbx_bi_create_dashboard" => create_dashboard(&arguments),
            "dbx_bi_rename_dashboard" => rename_dashboard(&arguments),
            "dbx_bi_delete_dashboard" => delete_dashboard(&arguments),
            "dbx_bi_add_panel" => add_panel(&arguments),
            "dbx_bi_update_panel" => update_panel(&arguments),
            "dbx_bi_delete_panel" => delete_panel(&arguments),
            "dbx_bi_set_panel_layout" => set_panel_layout(&arguments),
            "dbx_bi_reorder_panels" => reorder_panels(&arguments),
            "dbx_bi_list_folders" => list_folders(),
            "dbx_bi_create_folder" => create_folder(&arguments),
            "dbx_bi_rename_folder" => rename_folder(&arguments),
            "dbx_bi_delete_folder" => delete_folder(&arguments),
            "dbx_bi_move_dashboard" => move_dashboard(&arguments),
            "dbx_bi_get_settings" => get_settings(),
            "dbx_bi_set_filter_value" => set_filter_value(&arguments),
            "dbx_bi_set_refresh_interval" => set_refresh_interval(&arguments),
            "dbx_bi_set_folder_collapsed" => set_folder_collapsed(&arguments),
            other => tool_text(&format!("Unknown tool: {other}"), true),
        }
    }
}

fn storage_path() -> PathBuf {
    let dir = std::env::var("DBX_PLUGIN_DATA_DIR").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(dir).join("ui-storage.json")
}

fn read_raw() -> Value {
    fs::read_to_string(storage_path())
        .ok()
        .and_then(|text| serde_json::from_str::<Value>(&text).ok())
        .unwrap_or_else(default_state)
}

fn default_state() -> Value {
    json!({
        "folders": [],
        "dashboards": [],
        "activeDashboardId": "",
        "filterValues": {},
        "collapsedFolderIds": [],
        "refreshIntervalMs": 30000
    })
}

fn save_raw(raw: &Value) -> Result<(), String> {
    let path = storage_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = serde_json::to_string_pretty(raw).map_err(|error| error.to_string())?;
    fs::write(&path, text).map_err(|error| error.to_string())
}

fn ensure_defaults(state: &mut Value) {
    if !state.is_object() {
        *state = default_state();
        return;
    }
    let defaults = default_state();
    if let Some(object) = defaults.as_object() {
        for (key, value) in object {
            if state.get(key).is_none() {
                state[key] = value.clone();
            }
        }
    }
    if state.get("dashboards").and_then(Value::as_array).is_none() {
        state["dashboards"] = json!([]);
    }
}

fn mutate_state<F>(change: F) -> Result<Value, String>
where
    F: FnOnce(&mut Value) -> Result<Value, String>,
{
    let mut raw = read_raw();
    let wrapped = raw.get("dashboard").is_some();
    let state = if wrapped { raw.get_mut("dashboard").unwrap() } else { &mut raw };
    ensure_defaults(state);
    let result = change(state)?;
    save_raw(&raw)?;
    Ok(result)
}

fn dashboards(state: &Value) -> &[Value] {
    state.get("dashboards").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

fn dashboards_mut(state: &mut Value) -> &mut Vec<Value> {
    state["dashboards"].as_array_mut().expect("dashboards array ensured")
}

fn uid(prefix: &str) -> String {
    let millis = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{millis}-{sequence}")
}

fn required_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("Missing or empty argument: {key}"))
}

fn optional_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(Value::as_str).map(str::trim).filter(|value| !value.is_empty())
}

fn tool_text(text: &str, is_error: bool) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
}

fn tool_value(value: &Value) -> Value {
    let text = serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string());
    tool_text(&text, false)
}

fn list_dashboards() -> Value {
    let state = read_raw();
    let dashboards = if state.get("dashboard").is_some() {
        state.get("dashboard").and_then(|value| value.get("dashboards")).and_then(Value::as_array)
    } else {
        state.get("dashboards").and_then(Value::as_array)
    };
    let Some(items) = dashboards else {
        return tool_text("No dashboards in saved data.", false);
    };
    if items.is_empty() {
        return tool_text("No dashboards saved yet.", false);
    }
    let lines: Vec<String> = items
        .iter()
        .map(|dashboard| {
            let title = dashboard.get("title").and_then(Value::as_str).unwrap_or("Untitled");
            let id = dashboard.get("id").and_then(Value::as_str).unwrap_or("unknown");
            let count = dashboard.get("panels").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
            format!("- {title} [{id}] ({count} panels)")
        })
        .collect();
    tool_text(&lines.join("\n"), false)
}

fn get_dashboard(id: &str) -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    match dashboards(state).iter().find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id)) {
        Some(dashboard) => tool_value(dashboard),
        None => tool_text(&format!("Dashboard not found: {id}"), true),
    }
}

fn create_dashboard(args: &Value) -> Value {
    let title = match required_str(args, "title") {
        Ok(value) if value.len() <= 200 => value.to_string(),
        Ok(_) => return tool_text("Title is too long (max 200 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    let folder_id = optional_str(args, "folderId").unwrap_or("").to_string();
    match mutate_state(|state| {
        let dashboard = json!({
            "id": uid("dashboard"),
            "title": title,
            "folderId": folder_id,
            "order": dashboards(state).len() + 1,
            "panels": []
        });
        dashboards_mut(state).push(dashboard.clone());
        Ok(dashboard)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn rename_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let title = match required_str(args, "title") {
        Ok(value) if value.len() <= 200 => value,
        Ok(_) => return tool_text("Title is too long (max 200 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    match mutate_state(|state| {
        match dashboards_mut(state).iter_mut().find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id.as_str())) {
            Some(dashboard) => { dashboard["title"] = json!(title); Ok(dashboard.clone()) }
            None => Err(format!("Dashboard not found: {id}")),
        }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn delete_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let before = dashboards(state).len();
        dashboards_mut(state).retain(|dashboard| dashboard.get("id").and_then(Value::as_str) != Some(id.as_str()));
        if dashboards(state).len() == before { Err(format!("Dashboard not found: {id}")) } else { Ok(json!({ "deleted": id })) }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn new_panel(chart_type: &str, title: &str, sql: Option<&str>, index: usize) -> Value {
    json!({
        "id": uid("panel"),
        "chartType": chart_type,
        "title": title,
        "connectionId": "",
        "database": "",
        "sql": sql.unwrap_or("SELECT 1 AS value"),
        "config": { "padding": 4, "titlePosition": "top", "xColumn": 0, "yColumn": 1 },
        "x": 0,
        "y": index * 4,
        "w": 6,
        "h": 4
    })
}

fn add_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let chart_type = match required_str(args, "chartType") {
        Ok(value) if CHART_TYPES.contains(&value) => value.to_string(),
        Ok(value) => return tool_text(&format!("Unsupported chart type: {value}"), true),
        Err(error) => return tool_text(&error, true),
    };
    let title = optional_str(args, "title").unwrap_or("New panel").to_string();
    let sql = optional_str(args, "sql").map(str::to_string);
    match mutate_state(|state| {
        let Some(dashboard) = dashboards_mut(state).iter_mut().find(|d| d.get("id").and_then(Value::as_str) == Some(dashboard_id.as_str())) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let index = dashboard.get("panels").and_then(Value::as_array).map(Vec::len).unwrap_or(0);
        let panel = new_panel(&chart_type, &title, sql.as_deref(), index);
        dashboard["panels"].as_array_mut().expect("panels array").push(panel.clone());
        Ok(panel)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn update_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let Some(dashboard) = dashboards_mut(state).iter_mut().find(|d| d.get("id").and_then(Value::as_str) == Some(dashboard_id.as_str())) else {
            return Err(format!("Dashboard not found: {dashboard_id}"));
        };
        let panels = dashboard["panels"].as_array_mut().expect("panels array");
        let Some(panel) = panels.iter_mut().find(|panel| panel.get("id").and_then(Value::as_str) == Some(panel_id.as_str())) else {
            return Err(format!("Panel not found: {panel_id}"));
        };
        if let Some(title) = optional_str(args, "title") { panel["title"] = json!(title); }
        if let Some(sql) = optional_str(args, "sql") { panel["sql"] = json!(sql); }
        if let Some(chart_type) = optional_str(args, "chartType") {
            if !CHART_TYPES.contains(&chart_type) { return Err(format!("Unsupported chart type: {chart_type}")); }
            panel["chartType"] = json!(chart_type);
        }
        if let Some(config) = args.get("config").and_then(Value::as_object) {
            if !panel.get("config").and_then(Value::as_object).is_some() {
                panel["config"] = json!({});
            }
            let target = panel["config"].as_object_mut().expect("config object");
            for (key, value) in config { target.insert(key.clone(), value.clone()); }
        }
        Ok(panel.clone())
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn delete_panel(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let Some(dashboard) = dashboards_mut(state).iter_mut().find(|d| d.get("id").and_then(Value::as_str) == Some(dashboard_id.as_str())) else {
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

fn arg_i64(args: &Value, key: &str, min: i64, max: i64) -> Result<i64, String> {
    let value = args.get(key).and_then(Value::as_i64).ok_or_else(|| format!("Missing or invalid integer: {key}"))?;
    if value < min || value > max {
        Err(format!("{key} must be between {min} and {max}"))
    } else {
        Ok(value)
    }
}

fn folders(state: &Value) -> &[Value] {
    state.get("folders").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

fn folders_mut(state: &mut Value) -> &mut Vec<Value> {
    state["folders"].as_array_mut().expect("folders array ensured")
}

fn find_dashboard_mut<'a>(state: &'a mut Value, id: &str) -> Option<&'a mut Value> {
    dashboards_mut(state).iter_mut().find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id))
}

fn set_panel_layout(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let panel_id = match required_str(args, "panelId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let values = [
        ("x", 0, 11), ("y", 0, 1000), ("w", 1, 12), ("h", 1, 40),
    ];
    let mut layout = Vec::new();
    for (key, min, max) in values {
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
        for (key, value) in layout {
            panel[key] = json!(value);
        }
        Ok(panel.clone())
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn reorder_panels(args: &Value) -> Value {
    let dashboard_id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let Some(ids) = args.get("panelIds").and_then(Value::as_array) else {
        return tool_text("Missing or invalid argument: panelIds", true);
    };
    let ids: Vec<String> = ids.iter().filter_map(|id| id.as_str().map(str::to_string)).collect();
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

fn list_folders() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let items = folders(state);
    if items.is_empty() {
        return tool_text("No folders saved yet.", false);
    }
    let lines: Vec<String> = items
        .iter()
        .map(|folder| {
            let name = folder.get("name").and_then(Value::as_str).unwrap_or("New folder");
            let id = folder.get("id").and_then(Value::as_str).unwrap_or("unknown");
            let parent = folder.get("parentId").and_then(Value::as_str).unwrap_or("");
            format!("- {name} [{id}] parent={}", if parent.is_empty() { "root" } else { parent })
        })
        .collect();
    tool_text(&lines.join("\n"), false)
}

fn create_folder(args: &Value) -> Value {
    let name = match required_str(args, "name") {
        Ok(value) if value.len() <= 100 => value.to_string(),
        Ok(_) => return tool_text("Folder name is too long (max 100 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    let parent_id = optional_str(args, "parentId").unwrap_or("").to_string();
    match mutate_state(|state| {
        if !parent_id.is_empty() && !folders(state).iter().any(|folder| folder.get("id").and_then(Value::as_str) == Some(parent_id.as_str())) {
            return Err(format!("Parent folder not found: {parent_id}"));
        }
        let folder = json!({ "id": uid("folder"), "name": name, "parentId": parent_id, "order": folders(state).len() + 1 });
        folders_mut(state).push(folder.clone());
        Ok(folder)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn rename_folder(args: &Value) -> Value {
    let id = match required_str(args, "folderId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let name = match required_str(args, "name") {
        Ok(value) if value.len() <= 100 => value,
        Ok(_) => return tool_text("Folder name is too long (max 100 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    match mutate_state(|state| {
        match folders_mut(state).iter_mut().find(|folder| folder.get("id").and_then(Value::as_str) == Some(id.as_str())) {
            Some(folder) => { folder["name"] = json!(name); Ok(folder.clone()) }
            None => Err(format!("Folder not found: {id}")),
        }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn delete_folder(args: &Value) -> Value {
    let id = match required_str(args, "folderId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let parent = folders(state)
            .iter()
            .find(|folder| folder.get("id").and_then(Value::as_str) == Some(id.as_str()))
            .and_then(|folder| folder.get("parentId").and_then(Value::as_str).map(str::to_string))
            .ok_or_else(|| format!("Folder not found: {id}"))?;
        folders_mut(state).retain(|folder| folder.get("id").and_then(Value::as_str) != Some(id.as_str()));
        for folder in folders_mut(state).iter_mut() {
            if folder.get("parentId").and_then(Value::as_str) == Some(id.as_str()) {
                folder["parentId"] = json!(parent);
            }
        }
        for dashboard in dashboards_mut(state).iter_mut() {
            if dashboard.get("folderId").and_then(Value::as_str) == Some(id.as_str()) {
                dashboard["folderId"] = json!(parent);
            }
        }
        Ok(json!({ "deleted": id, "movedTo": parent }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn move_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let folder_id = optional_str(args, "folderId").unwrap_or("").to_string();
    match mutate_state(|state| {
        if !folder_id.is_empty() && !folders(state).iter().any(|folder| folder.get("id").and_then(Value::as_str) == Some(folder_id.as_str())) {
            return Err(format!("Folder not found: {folder_id}"));
        }
        let dashboard = find_dashboard_mut(state, &id).ok_or_else(|| format!("Dashboard not found: {id}"))?;
        dashboard["folderId"] = json!(folder_id);
        Ok(dashboard.clone())
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn get_settings() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    tool_value(&json!({
        "filterValues": state.get("filterValues").cloned().unwrap_or_else(|| json!({})),
        "refreshIntervalMs": state.get("refreshIntervalMs").cloned().unwrap_or_else(|| json!(30000)),
        "collapsedFolderIds": state.get("collapsedFolderIds").cloned().unwrap_or_else(|| json!([]))
    }))
}

fn set_filter_value(args: &Value) -> Value {
    let key = match required_str(args, "key") { Ok(value) if value.len() <= 100 => value.to_string(), Ok(_) => return tool_text("Key is too long.", true), Err(e) => return tool_text(&e, true) };
    let value = match required_str(args, "value") { Ok(value) if value.len() <= 500 => value.to_string(), Ok(_) => return tool_text("Value is too long.", true), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        if !state.get("filterValues").and_then(Value::as_object).is_some() { state["filterValues"] = json!({}); }
        state["filterValues"][key.clone()] = json!(value);
        Ok(json!({ "key": key, "value": value }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn set_refresh_interval(args: &Value) -> Value {
    let interval = match arg_i64(args, "intervalMs", 5000, 60000) { Ok(value) => value, Err(e) => return tool_text(&e, true) };
    if ![5000, 10000, 30000, 60000].contains(&interval) {
        return tool_text("intervalMs must be 5000, 10000, 30000 or 60000.", true);
    }
    match mutate_state(|state| {
        state["refreshIntervalMs"] = json!(interval);
        Ok(json!({ "refreshIntervalMs": interval }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn set_folder_collapsed(args: &Value) -> Value {
    let id = match required_str(args, "folderId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let collapsed = match args.get("collapsed").and_then(Value::as_bool) { Some(value) => value, None => return tool_text("Missing or invalid argument: collapsed", true) };
    match mutate_state(|state| {
        let mut ids: Vec<String> = state
            .get("collapsedFolderIds")
            .and_then(Value::as_array)
            .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        ids.retain(|item| item != &id);
        if collapsed { ids.push(id.clone()); }
        state["collapsedFolderIds"] = json!(ids);
        Ok(json!({ "folderId": id, "collapsed": collapsed }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn connection_id(params: &Value) -> Result<&str, PluginError> {
    params
        .get("connection")
        .and_then(|connection| connection.get("id"))
        .and_then(Value::as_str)
        .ok_or_else(|| PluginError::new(-32602, "Missing connection id"))
}

fn main() -> std::io::Result<()> {
    let metadata = PluginMetadata::new("io.github.wildan14ar.dbx-bi", env!("CARGO_PKG_VERSION"))
        .with_capability("connections");
    PluginServer::new(metadata, Plugin::default()).serve()
}
