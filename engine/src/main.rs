mod core;
mod tools;

use std::collections::HashSet;
use std::sync::Mutex;

use dbx_plugin_sdk::{
    PluginEmitter, PluginError, PluginHandler, PluginMetadata, PluginServer, RequestContext,
};
use serde_json::{json, Value};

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

fn main() -> std::io::Result<()> {
    let metadata = PluginMetadata::new("io.github.wildan14ar.bitools", env!("CARGO_PKG_VERSION"))
        .with_capability("connections");
    PluginServer::new(metadata, Plugin::default()).serve()
}
