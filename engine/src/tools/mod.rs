use serde_json::{json, Value};

pub mod dashboard;
pub mod folder;
pub mod panel;
pub mod settings;

use crate::core::util::tool_text;

const CHART_TYPES: &[&str] = &["text", "kpi", "table", "bar", "line", "area", "pie", "filter"];

pub fn mcp_tools() -> Value {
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

pub fn call_tool(params: &Value) -> Value {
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
        "dbx_bi_list_dashboards" => dashboard::list_dashboards(),
        "dbx_bi_get_dashboard" => match arguments.get("dashboardId").and_then(Value::as_str) {
            Some(id) => dashboard::get_dashboard(id),
            None => tool_text("Missing or empty argument: dashboardId", true),
        },
        "dbx_bi_create_dashboard" => dashboard::create_dashboard(&arguments),
        "dbx_bi_rename_dashboard" => dashboard::rename_dashboard(&arguments),
        "dbx_bi_delete_dashboard" => dashboard::delete_dashboard(&arguments),
        "dbx_bi_add_panel" => panel::add_panel(&arguments),
        "dbx_bi_update_panel" => panel::update_panel(&arguments),
        "dbx_bi_delete_panel" => panel::delete_panel(&arguments),
        "dbx_bi_set_panel_layout" => panel::set_panel_layout(&arguments),
        "dbx_bi_reorder_panels" => panel::reorder_panels(&arguments),
        "dbx_bi_list_folders" => folder::list_folders(),
        "dbx_bi_create_folder" => folder::create_folder(&arguments),
        "dbx_bi_rename_folder" => folder::rename_folder(&arguments),
        "dbx_bi_delete_folder" => folder::delete_folder(&arguments),
        "dbx_bi_move_dashboard" => folder::move_dashboard(&arguments),
        "dbx_bi_get_settings" => settings::get_settings(),
        "dbx_bi_set_filter_value" => settings::set_filter_value(&arguments),
        "dbx_bi_set_refresh_interval" => settings::set_refresh_interval(&arguments),
        "dbx_bi_set_folder_collapsed" => settings::set_folder_collapsed(&arguments),
        other => tool_text(&format!("Unknown tool: {other}"), true),
    }
}
