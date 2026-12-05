use std::collections::HashSet;
use std::path::PathBuf;
use std::sync::Mutex;

use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{json, Value};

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
    json!({
        "tools": [
            {
                "name": "dbx_bi_ping",
                "description": "Check that the DBX BI MCP sidecar is available.",
                "inputSchema": { "type": "object", "properties": {} },
                "annotations": { "readOnlyHint": true }
            },
            {
                "name": "dbx_bi_connection_info",
                "description": "Describe the DBX connection bound to this AI conversation.",
                "inputSchema": {
                    "type": "object",
                    "properties": { "connectionId": { "type": "string" } },
                    "required": ["connectionId"]
                },
                "annotations": { "readOnlyHint": true }
            },
            {
                "name": "dbx_bi_list_dashboards",
                "description": "List dashboard titles and panel counts saved by the DBX BI workbench.",
                "inputSchema": { "type": "object", "properties": {} },
                "annotations": { "readOnlyHint": true }
            }
        ]
    })
}

impl Plugin {
    fn call_tool(&self, params: &Value) -> Value {
        let tool = params.get("tool").and_then(Value::as_str).unwrap_or("");
        let connection = params
            .pointer("/lifecycle/connection")
            .cloned()
            .unwrap_or_else(|| json!({}));

        match tool {
            "dbx_bi_ping" => tool_result("DBX BI MCP sidecar is ready.", false),
            "dbx_bi_connection_info" => {
                let id = connection.get("id").and_then(Value::as_str).unwrap_or("unknown");
                let name = connection.get("name").and_then(Value::as_str).unwrap_or("unknown");
                tool_result(&format!("Connection {name} ({id}) is bound to this AI conversation."), false)
            }
            "dbx_bi_list_dashboards" => list_dashboards(),
            other => tool_result(&format!("Unknown tool: {other}"), true),
        }
    }
}

fn list_dashboards() -> Value {
    let dir = PathBuf::from(
        std::env::var("DBX_PLUGIN_DATA_DIR").unwrap_or_else(|_| ".".to_string()),
    );
    let path = dir.join("ui-storage.json");
    let text = match std::fs::read_to_string(&path) {
        Ok(value) => value,
        Err(_) => return tool_result("No saved dashboards found yet.", false),
    };
    let storage: Value = match serde_json::from_str(&text) {
        Ok(value) => value,
        Err(_) => return tool_result("Saved dashboard data is not valid JSON.", true),
    };
    let state = storage.get("dashboard").unwrap_or(&storage);
    let dashboards = state.get("dashboards").and_then(Value::as_array);
    let Some(dashboards) = dashboards else {
        return tool_result("No dashboards in saved data.", false);
    };
    if dashboards.is_empty() {
        return tool_result("No dashboards saved yet.", false);
    }
    let lines: Vec<String> = dashboards
        .iter()
        .map(|dashboard| {
            let title = dashboard.get("title").and_then(Value::as_str).unwrap_or("Untitled");
            let count = dashboard
                .get("panels")
                .and_then(Value::as_array)
                .map(|panels| panels.len())
                .unwrap_or(0);
            format!("- {title} ({count} panels)")
        })
        .collect();
    tool_result(&lines.join("\n"), false)
}

fn tool_result(text: &str, is_error: bool) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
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
