use serde_json::{json, Value};

use crate::core::storage::{dashboards, dashboards_mut, find_dashboard_mut, mutate_state, read_raw, uid};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

pub fn list_dashboards() -> Value {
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

pub fn get_dashboard(id: &str) -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    match dashboards(state).iter().find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id)) {
        Some(dashboard) => tool_value(dashboard),
        None => tool_text(&format!("Dashboard not found: {id}"), true),
    }
}

pub fn export_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") {
        Ok(value) => value,
        Err(error) => return tool_text(&error, true),
    };
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let mut filter_values = json!({});
    filter_values[id] = state.get("filterValues").and_then(|values| values.get(id)).cloned().unwrap_or_else(|| json!({}));
    match dashboards(state).iter().find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id)) {
        Some(dashboard) => tool_value(&json!({
            "app": "io.github.wildan14ar.bitools",
            "schemaVersion": 1,
            "kind": "dashboard",
            "folders": state.get("folders").cloned().unwrap_or_else(|| json!([])),
            "dashboards": [dashboard],
            "activeDashboardId": id,
            "filterValues": filter_values,
            "collapsedFolderIds": state.get("collapsedFolderIds").cloned().unwrap_or_else(|| json!([])),
            "refreshIntervalMs": state.get("refreshIntervalMs").cloned().unwrap_or_else(|| json!(30000)),
            "defaultQueryConnectionId": state.get("defaultQueryConnectionId").cloned(),
            "biConnections": state.get("biConnections").cloned().unwrap_or_else(|| json!([])),
        })),
        None => tool_text(&format!("Dashboard not found: {id}"), true),
    }
}

pub fn create_dashboard(args: &Value) -> Value {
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

pub fn rename_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let title = match required_str(args, "title") {
        Ok(value) if value.len() <= 200 => value,
        Ok(_) => return tool_text("Title is too long (max 200 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    match mutate_state(|state| {
        match find_dashboard_mut(state, &id) {
            Some(dashboard) => { dashboard["title"] = json!(title); Ok(dashboard.clone()) }
            None => Err(format!("Dashboard not found: {id}")),
        }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn delete_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let before = dashboards(state).len();
        dashboards_mut(state).retain(|dashboard| dashboard.get("id").and_then(Value::as_str) != Some(id.as_str()));
        if dashboards(state).len() == before {
            Err(format!("Dashboard not found: {id}"))
        } else {
            Ok(json!({ "deleted": id }))
        }
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}
