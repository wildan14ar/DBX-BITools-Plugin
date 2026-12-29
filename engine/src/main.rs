#![recursion_limit = "256"] // The notes for agents are one large json!.

mod core;
mod tools;

use std::collections::HashSet;
use std::sync::Mutex;

use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{json, Value};

use crate::core::{history, status, storage};
use crate::core::util::connection_id;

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
                "message": "BITools sidecar is ready."
            })),
            "connection/connect" => self.connect(&params),
            "connection/disconnect" => self.disconnect(&params),
            "mcp/tools" => Ok(tools::mcp_tools()),
            // Called by the workbench: versions do not fit in the plugin storage.
            "history/list" => Ok(history::list()),
            "history/get" => history::get(text(&params, "dashboardId"), text(&params, "versionId"))
                .ok_or_else(|| PluginError::new(-32602, "Version not found")),
            "history/add" => history::record(&params["dashboard"], "you")
                .map(|_| json!({ "success": true }))
                .map_err(|error| PluginError::new(-32000, error)),
            // The workbench keeps its state here: one place that saves in one piece.
            "storage/read" => storage::read_shared(text(&params, "revision"))
                .map_err(|error| PluginError::new(-32000, error)),
            "storage/write" => storage::write_shared(&params["state"], text(&params, "revision"))
                .map_err(|error| PluginError::new(-32000, error)),
            // Only the workbench can query DBX, so it tells how each panel went.
            "status/report" => status::report(&params)
                .map(|_| json!({ "success": true }))
                .map_err(|error| PluginError::new(-32000, error)),
            "mcp/call" => Ok(tools::call_tool(&params)),
            _ => Err(PluginError::method_not_found(method)),
        }
    }
}

impl Plugin {
    fn connect(&self, params: &Value) -> Result<Value, PluginError> {
        let id = connection_id(params)?;
        self.connections
            .lock()
            .map_err(|_| PluginError::new(-32000, "Connection registry is poisoned"))?
            .insert(id.to_string());
        Ok(json!({ "success": true }))
    }

    fn disconnect(&self, params: &Value) -> Result<Value, PluginError> {
        let id = connection_id(params)?;
        self.connections
            .lock()
            .map_err(|_| PluginError::new(-32000, "Connection registry is poisoned"))?
            .remove(id);
        Ok(json!({ "success": true }))
    }
}

fn text<'a>(params: &'a Value, key: &str) -> &'a str {
    params.get(key).and_then(Value::as_str).unwrap_or("")
}

fn main() -> std::io::Result<()> {
    let metadata = PluginMetadata::new("io.github.wildan14ar.bitools", env!("CARGO_PKG_VERSION"))
        .with_capability("connections");
    PluginServer::new(metadata, Plugin::default()).serve()
}
