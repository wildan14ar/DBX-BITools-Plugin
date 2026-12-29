use serde_json::{json, Value};

pub mod build;
pub mod check;
pub mod connection;
pub mod dashboard;
pub mod folder;
pub mod mcp;
pub mod metric;
pub mod panel;
pub mod settings;
pub mod version;

use crate::core::util::tool_text;
use crate::tools::panel::CHART_TYPES;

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
            read("bitools_ping", "Check that the BITools MCP sidecar is available.", json!({}), json!([])),
            read("bitools_connection_info", "Describe the DBX connection bound to this AI conversation.",
                json!({ "connectionId": { "type": "string" } }), json!(["connectionId"])),
            read("bitools_list_dashboards", "List saved dashboards with their id, number of panels and folder id.", json!({}), json!([])),
            read("bitools_get_dashboard", "Get one dashboard with its panels and chart config.",
                json!({ "dashboardId": { "type": "string" } }), json!(["dashboardId"])),
            read("bitools_export_dashboard", "Export one dashboard as an importable backup JSON.",
                json!({ "dashboardId": { "type": "string" } }), json!(["dashboardId"])),
            write("bitools_export_workspace", "Write a backup of all dashboards, folders, connections (names only, never passwords) and metrics to a file on this computer, and get its path.", json!({}), json!([])),
            read("bitools_get_panel_status", "See how each panel of a dashboard turned out: error (also a mermaid diagram with a mistake, with its line), empty, waiting_for_filter (a required filter has no value yet, which is not a fault), row count, result columns, and whether rows were cut off. Call it after creating or changing panels; needs BITools to be open.",
                json!({ "dashboardId": { "type": "string" }, "panelId": { "type": "string", "description": "Only this panel." } }), json!(["dashboardId"])),
            write("bitools_build_dashboard", "Create a complete dashboard with all its panels in one call; the best way to make a new one. Everything is checked first: with any problem nothing is saved and all problems are listed. Read bitools://layout-guide and bitools://chart-config first.",
                json!({
                    "title": { "type": "string" },
                    "folderId": { "type": "string" },
                    "targetConnection": { "type": "string", "description": "BITools connection for every panel that names none itself." },
                    "tabs": { "type": "array", "items": { "type": "string" }, "description": "Optional titles of 2 to 20 tabs." },
                    "refreshIntervalMs": { "type": "integer", "enum": settings::REFRESH_INTERVALS },
                    "panels": { "type": "array", "items": { "type": "object", "properties": {
                        "chartType": { "type": "string", "enum": CHART_TYPES },
                        "title": { "type": "string" },
                        "sql": { "type": "string" },
                        "targetConnection": { "type": "string" },
                        "config": { "type": "object", "description": "metric takes a metric name; drill takes { dashboardId, tab, params }, where tab alone means a tab of this dashboard; see drillNote and detailNote in bitools://chart-config." },
                        "tab": { "type": "string", "description": "Tab title, or * for every tab. Default: the first tab." },
                        "x": { "type": "integer" }, "y": { "type": "integer" }, "w": { "type": "integer" }, "h": { "type": "integer" }
                    }, "required": ["chartType"] }, "description": "Leave out x and y to have a panel placed in the next free spot." },
                    "validateOnly": { "type": "boolean", "description": "Only check, save nothing." }
                }), json!(["title", "panels"])),
            write("bitools_duplicate_dashboard", "Copy a dashboard with its panels, tabs and filter values.",
                json!({ "dashboardId": { "type": "string" }, "title": { "type": "string" } }), json!(["dashboardId"])),
            write("bitools_set_tabs", "Set the tabs of a dashboard in order. A tab that keeps its title or id keeps its panels; an empty list removes all tabs. Put panels on a tab with the tab argument of bitools_add_panel or bitools_update_panel.",
                json!({
                    "dashboardId": { "type": "string" },
                    "tabs": { "type": "array", "items": { "type": "object", "properties": {
                        "title": { "type": "string" },
                        "id": { "type": "string", "description": "Id of an existing tab, to rename it." }
                    }, "required": ["title"] } }
                }), json!(["dashboardId", "tabs"])),
            read("bitools_list_versions", "List earlier versions of dashboards, including deleted ones.",
                json!({ "dashboardId": { "type": "string" } }), json!([])),
            write("bitools_restore_version", "Put back an earlier version of a dashboard, or a deleted dashboard. The current version is kept in the history.",
                json!({ "dashboardId": { "type": "string" }, "versionId": { "type": "string" } }), json!(["dashboardId", "versionId"])),
            read("bitools_list_metrics", "Read the company's own metric definitions. Read this before writing SQL for, or explaining, a business number.", json!({}), json!([])),
            write("bitools_save_metric", "Create a metric definition, or change the one with this name. Only save what the user has confirmed.",
                json!({
                    "name": { "type": "string" },
                    "definition": { "type": "string", "description": "In words: what it counts and what it leaves out. Required for a new metric." },
                    "sql": { "type": "string", "description": "SQL expression or query. An empty text removes it." },
                    "unit": { "type": "string" },
                    "target": { "type": "string" },
                    "lowerIsBetter": { "type": "boolean" },
                    "newName": { "type": "string" }
                }), json!(["name"])),
            write("bitools_delete_metric", "Delete a metric definition.",
                json!({ "name": { "type": "string" } }), json!(["name"])),
            write("bitools_create_dashboard", "Create an empty dashboard. To create one with panels, use bitools_build_dashboard.",
                json!({ "title": { "type": "string" }, "folderId": { "type": "string" } }), json!(["title"])),
            write("bitools_rename_dashboard", "Rename a dashboard.",
                json!({ "dashboardId": { "type": "string" }, "title": { "type": "string" } }), json!(["dashboardId", "title"])),
            write("bitools_delete_dashboard", "Delete a dashboard and all its panels.",
                json!({ "dashboardId": { "type": "string" } }), json!(["dashboardId"])),
            write("bitools_add_panel", "Add a chart panel to a dashboard. Mistakes in sql or config, or a mermaid diagram that cannot be drawn, are listed and nothing is saved. Every chart needs sql and targetConnection, a BITools connection, except text and mermaid diagrams without placeholders. Call sequentially, then set layout via bitools_set_panel_layout; see bitools://layout-guide.",
                json!({
                    "dashboardId": { "type": "string" },
                    "chartType": { "type": "string", "enum": CHART_TYPES },
                    "title": { "type": "string" },
                    "sql": { "type": "string" },
                    "targetConnection": { "type": "string", "description": "Name of a BITools connection (biConnections in bitools_get_settings). It includes the database." },
                    "tab": { "type": "string", "description": "Title or id of a tab, or * for every tab." },
                    "config": { "type": "object" }
                }), json!(["dashboardId", "chartType"])),
            write("bitools_update_panel", "Update a panel title, SQL, chart type, connection or config. config only needs the options that change; null puts one back to its default. Mistakes are listed and nothing is saved. targetConnection must name a BITools connection.",
                json!({
                    "dashboardId": { "type": "string" },
                    "panelId": { "type": "string" },
                    "title": { "type": "string" },
                    "sql": { "type": "string" },
                    "chartType": { "type": "string", "enum": CHART_TYPES },
                    "targetConnection": { "type": "string", "description": "Name of a BITools connection (biConnections in bitools_get_settings). It includes the database." },
                    "tab": { "type": "string", "description": "Title or id of a tab, or * for every tab." },
                    "config": { "type": "object" }
                }), json!(["dashboardId", "panelId"])),
            write("bitools_delete_panel", "Delete one chart panel from a dashboard.",
                json!({ "dashboardId": { "type": "string" }, "panelId": { "type": "string" } }),
                json!(["dashboardId", "panelId"])),
            write("bitools_duplicate_panel", "Copy a panel within its dashboard; the copy is placed below the others.",
                json!({ "dashboardId": { "type": "string" }, "panelId": { "type": "string" }, "title": { "type": "string" } }),
                json!(["dashboardId", "panelId"])),
            write("bitools_set_panel_layout", "Set a panel position and size on the 12-column grid (x+w<=12, w/h 1..12, y>=0). Call after every add_panel; see bitools://layout-guide.",
                json!({
                    "dashboardId": { "type": "string" },
                    "panelId": { "type": "string" },
                    "x": { "type": "integer" }, "y": { "type": "integer" },
                    "w": { "type": "integer" }, "h": { "type": "integer" }
                }), json!(["dashboardId", "panelId", "x", "y", "w", "h"])),
            write("bitools_reorder_panels", "Reorder panels with an explicit list of panel ids.",
                json!({ "dashboardId": { "type": "string" }, "panelIds": { "type": "array", "items": { "type": "string" } } }),
                json!(["dashboardId", "panelIds"])),
            read("bitools_list_folders", "List saved folders with their parent ids, and the order of everything in the sidebar.", json!({}), json!([])),
            write("bitools_create_folder", "Create a folder at the root or inside another folder.",
                json!({ "name": { "type": "string" }, "parentId": { "type": "string" } }), json!(["name"])),
            write("bitools_rename_folder", "Rename a folder.",
                json!({ "folderId": { "type": "string" }, "name": { "type": "string" } }), json!(["folderId", "name"])),
            write("bitools_delete_folder", "Delete a folder and move its children to its parent.",
                json!({ "folderId": { "type": "string" } }), json!(["folderId"])),
            write("bitools_move_folder", "Move a folder into another folder or to the root, and choose its place there.",
                json!({
                    "folderId": { "type": "string" },
                    "parentId": { "type": "string", "description": "Folder to put it in; an empty text is the root. Left out, it follows beforeId or afterId, or goes to the root." },
                    "beforeId": { "type": "string", "description": "Place it right above this item. At the root that can be a folder or dashboard, inside a folder another folder." },
                    "afterId": { "type": "string", "description": "Place it right below this item." }
                }), json!(["folderId"])),
            write("bitools_move_dashboard", "Move a dashboard to a folder or the root, and choose its place there.",
                json!({
                    "dashboardId": { "type": "string" },
                    "folderId": { "type": "string", "description": "Folder to put it in; an empty text is the root. Left out, it follows beforeId or afterId, or goes to the root." },
                    "beforeId": { "type": "string", "description": "Place it right above this item. At the root that can be a folder or dashboard, inside a folder another dashboard." },
                    "afterId": { "type": "string", "description": "Place it right below this item." }
                }), json!(["dashboardId"])),
            read("bitools_get_settings", "Read filter values, refresh interval, collapsed folders and the BITools connections (biConnections) that targetConnection can name.", json!({}), json!([])),
            write("bitools_save_connection", "Create a BITools connection, or change the one with this name: link it to a DBX connection (its name) and database, or rename it. Panels use it through targetConnection and follow every change.",
                json!({
                    "name": { "type": "string" },
                    "dbxConnection": { "type": "string", "description": "Name of the DBX connection, or its id when several share the name. Required for a new connection." },
                    "database": { "type": "string" },
                    "newName": { "type": "string", "description": "Renames an existing connection and updates its panels." }
                }), json!(["name"])),
            write("bitools_delete_connection", "Delete a BITools connection; the DBX connection behind it stays. If panels use it, it is refused unless replaceWith names the connection to move them to.",
                json!({ "name": { "type": "string" }, "replaceWith": { "type": "string", "description": "Name of another BITools connection for its panels." } }), json!(["name"])),
            write("bitools_set_filter_value", "Set one filter value for a dashboard; an empty text clears it. Date ranges use <key>_from and <key>_to, with a date or, in both, a period such as @this_month.",
                json!({ "dashboardId": { "type": "string" }, "key": { "type": "string" }, "value": { "type": "string" } }), json!(["key", "value"])),
            write("bitools_set_filter_values", "Set several filter values for a dashboard at once.",
                json!({ "dashboardId": { "type": "string" }, "values": { "type": "object" } }), json!(["values"])),
            write("bitools_clear_filters", "Clear all filter values for a dashboard.",
                json!({ "dashboardId": { "type": "string" } }), json!([])),
            write("bitools_set_refresh_interval", "Set the auto-refresh interval in milliseconds, 0 for off. With dashboardId it applies to that dashboard, otherwise to every dashboard without its own interval. useGeneral instead makes that dashboard, or all of them, follow the general interval again.",
                json!({ "dashboardId": { "type": "string" }, "intervalMs": { "type": "integer", "enum": settings::REFRESH_INTERVALS }, "useGeneral": { "type": "boolean" } }), json!([])),
            write("bitools_set_folder_collapsed", "Expand or collapse a folder in the sidebar.",
                json!({ "folderId": { "type": "string" }, "collapsed": { "type": "boolean" } }),
                json!(["folderId", "collapsed"])),
            read("bitools_list_resources", "List BITools resources: dashboards, settings, chart config, layout guide, and the data analyst, business analyst and Mermaid diagram skills.", json!({}), json!([])),
            read("bitools_read_resource", "Read one BITools resource by URI. Read bitools://skills/data-analyst before answering a data question or writing panel SQL, and bitools://skills/business-analyst before choosing KPIs, explaining a change or recommending actions. Read bitools://skills/mermaid before writing a mermaid diagram.",
                json!({ "uri": { "type": "string" } }), json!(["uri"])),
            read("bitools_list_prompts", "List reusable BITools prompt templates, such as analyze-data, business-review and check-dashboard.", json!({}), json!([])),
            read("bitools_get_prompt", "Render a BITools prompt template with arguments.",
                json!({ "name": { "type": "string" }, "arguments": { "type": "object" } }), json!(["name"]))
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
        "bitools_ping" => tool_text("BITools MCP sidecar is ready.", false),
        "bitools_connection_info" => {
            let id = connection.get("id").and_then(Value::as_str).unwrap_or("unknown");
            let name = connection.get("name").and_then(Value::as_str).unwrap_or("unknown");
            tool_text(&format!("Connection {name} ({id}) is bound to this AI conversation."), false)
        }
        "bitools_list_dashboards" => dashboard::list_dashboards(),
        "bitools_get_dashboard" => match arguments.get("dashboardId").and_then(Value::as_str) {
            Some(id) => dashboard::get_dashboard(id),
            None => tool_text("Missing or empty argument: dashboardId", true),
        },
        "bitools_export_dashboard" => dashboard::export_dashboard(&arguments),
        "bitools_export_workspace" => dashboard::export_workspace(),
        "bitools_get_panel_status" => dashboard::panel_status(&arguments),
        "bitools_build_dashboard" => build::build_dashboard(&arguments),
        "bitools_duplicate_dashboard" => dashboard::duplicate_dashboard(&arguments),
        "bitools_duplicate_panel" => panel::duplicate_panel(&arguments),
        "bitools_set_tabs" => dashboard::set_tabs(&arguments),
        "bitools_list_versions" => version::list_versions(&arguments),
        "bitools_restore_version" => version::restore_version(&arguments),
        "bitools_list_metrics" => metric::list_metrics(),
        "bitools_save_metric" => metric::save_metric(&arguments),
        "bitools_delete_metric" => metric::delete_metric(&arguments),
        "bitools_create_dashboard" => dashboard::create_dashboard(&arguments),
        "bitools_rename_dashboard" => dashboard::rename_dashboard(&arguments),
        "bitools_delete_dashboard" => dashboard::delete_dashboard(&arguments),
        "bitools_add_panel" => panel::add_panel(&arguments),
        "bitools_update_panel" => panel::update_panel(&arguments),
        "bitools_delete_panel" => panel::delete_panel(&arguments),
        "bitools_set_panel_layout" => panel::set_panel_layout(&arguments),
        "bitools_reorder_panels" => panel::reorder_panels(&arguments),
        "bitools_list_folders" => folder::list_folders(),
        "bitools_create_folder" => folder::create_folder(&arguments),
        "bitools_rename_folder" => folder::rename_folder(&arguments),
        "bitools_delete_folder" => folder::delete_folder(&arguments),
        "bitools_move_folder" => folder::move_folder(&arguments),
        "bitools_move_dashboard" => folder::move_dashboard(&arguments),
        "bitools_get_settings" => settings::get_settings(),
        "bitools_save_connection" => connection::save_connection(&arguments),
        "bitools_delete_connection" => connection::delete_connection(&arguments),
        "bitools_set_filter_value" => settings::set_filter_value(&arguments),
        "bitools_set_filter_values" => settings::set_filter_values(&arguments),
        "bitools_clear_filters" => settings::clear_filters(&arguments),
        "bitools_set_refresh_interval" => settings::set_refresh_interval(&arguments),
        "bitools_set_folder_collapsed" => settings::set_folder_collapsed(&arguments),
        "bitools_list_resources" => mcp::list_resources(),
        "bitools_read_resource" => mcp::read_resource(&arguments),
        "bitools_list_prompts" => mcp::list_prompts(),
        "bitools_get_prompt" => mcp::get_prompt(&arguments),
        other => tool_text(&format!("Unknown tool: {other}"), true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn tool_catalog_has_unique_names_and_schemas() {
        let tools = mcp_tools().get("tools").and_then(Value::as_array).expect("tools array").clone();
        assert_eq!(tools.len(), 42);
        let mut names = HashSet::new();
        for tool in &tools {
            let name = tool.get("name").and_then(Value::as_str).expect("tool name");
            assert!(names.insert(name), "duplicate tool: {name}");
            assert!(tool.get("inputSchema").is_some(), "missing input schema: {name}");
        }
    }

    #[test]
    fn ping_and_unknown_tool_are_dispatched() {
        let ping = call_tool(&json!({ "tool": "bitools_ping" }));
        assert!(format!("{ping}").contains("ready"));
        let unknown = call_tool(&json!({ "tool": "not_a_tool" }));
        assert!(format!("{unknown}").contains("Unknown tool"));
    }
}
