use serde_json::{json, Value};

use crate::core::status;
use crate::core::storage::{dashboards, dashboards_mut, find_dashboard_mut, folders, mutate_state, read_raw, storage_path, uid, write_atomic};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};
use crate::tools::build::{dashboard_tabs, tab_id};
use crate::tools::metric::metrics;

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
            let folder = dashboard.get("folderId").and_then(Value::as_str).filter(|id| !id.is_empty()).unwrap_or("root");
            format!("- {title} [{id}] ({count} panels) folder={folder}")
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
            "metrics": used_metrics(metrics(state), dashboard),
        })),
        None => tool_text(&format!("Dashboard not found: {id}"), true),
    }
}

/// Writes a backup of everything to a file: as a tool result it would be far too long.
pub fn export_workspace() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    if dashboards(state).is_empty() { return tool_text("There are no dashboards to back up.", true); }
    let mut backup = json!({ "app": "io.github.wildan14ar.bitools", "schemaVersion": 1, "kind": "full" });
    for key in ["folders", "dashboards", "activeDashboardId", "filterValues", "collapsedFolderIds", "refreshIntervalMs", "defaultQueryConnectionId", "biConnections", "metrics"] {
        if let Some(value) = state.get(key).filter(|value| !value.is_null()) { backup[key] = value.clone(); }
    }
    let path = storage_path().with_file_name("exports").join(format!("{}.json", uid("bitools-backup")));
    match serde_json::to_string_pretty(&backup).map_err(|error| error.to_string()).and_then(|text| write_atomic(&path, &text).map(|_| text.len())) {
        Ok(bytes) => tool_value(&json!({ "file": path, "bytes": bytes, "dashboards": dashboards(state).len(), "next": "Tell the user where the file is. It is restored in BITools with Backup, Import a backup; that replaces the workspace." })),
        Err(error) => tool_text(&format!("The backup could not be written: {error}"), true),
    }
}

fn used_metrics<'a>(metrics: &'a [Value], dashboard: &Value) -> Vec<&'a Value> {
    let used: Vec<&Value> = dashboard["panels"].as_array().into_iter().flatten().filter_map(|panel| panel.pointer("/config/metric")).collect();
    metrics.iter().filter(|metric| used.contains(&&metric["id"])).collect()
}

pub fn panel_status(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value, Err(error) => return tool_text(&error, true) };
    let panel_id = optional_str(args, "panelId");
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let Some(dashboard) = dashboards(state).iter().find(|dashboard| dashboard["id"] == json!(id)) else {
        return tool_text(&format!("Dashboard not found: {id}"), true);
    };
    let mut result = status::of_dashboard(dashboard, panel_id);
    if panel_id.is_some() && result["panels"].as_array().is_some_and(Vec::is_empty) {
        return tool_text(&format!("Panel not found: {}", panel_id.unwrap_or("")), true);
    }
    result["note"] = json!("States: ok, empty (no rows), error, changed_since_last_run, not_loaded, no_query (text without {column} placeholders, filters with fixed options). A mermaid panel is ok only when the diagram was drawn; its error names the line of the diagram, after the rows were filled in. The workbench runs the queries, with the filter values set there, and only for panels on screen or just written by a tool: for not_loaded or changed_since_last_run ask the user to open the dashboard and scroll to the panel, then call this again. truncated means rows are missing, so totals are too low. at is in ms.");
    tool_value(&result)
}

/// The new list of tabs; one that keeps its title or id keeps its panels.
fn merge_tabs(current: &[Value], wanted: &[Value]) -> Result<Vec<Value>, String> {
    let mut tabs: Vec<Value> = Vec::new();
    for item in wanted {
        let title = item.as_str().or_else(|| item["title"].as_str()).map(str::trim).filter(|title| !title.is_empty())
            .ok_or("Every tab needs a title.")?;
        let id = match item["id"].as_str() {
            Some(id) if current.iter().any(|tab| tab["id"] == json!(id)) => id.to_string(),
            Some(id) => return Err(format!("There is no tab with id {id}.")),
            None => tab_id(current, title).filter(|id| id != "*").unwrap_or_else(|| uid("tab")),
        };
        if tab_id(&tabs, title).is_some() || tabs.iter().any(|tab| tab["id"] == json!(id)) { return Err(format!("The tab {title} is listed twice.")); }
        tabs.push(json!({ "id": id, "title": title }));
    }
    if tabs.len() == 1 || tabs.len() > 20 { return Err("Give 2 to 20 tabs, or an empty list to remove them all.".to_string()); }
    Ok(tabs)
}

pub fn set_tabs(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let Some(wanted) = args.get("tabs").and_then(Value::as_array) else { return tool_text("Missing or invalid argument: tabs", true) };
    match mutate_state(|state| {
        let Some(dashboard) = find_dashboard_mut(state, &id) else { return Err(format!("Dashboard not found: {id}")) };
        let current = dashboard_tabs(dashboard).to_vec();
        let tabs = merge_tabs(&current, wanted)?;
        // Panels without a tab show on the first one; name it, in case another becomes the first.
        let first = current.first().and_then(|tab| tab["id"].as_str()).unwrap_or("").to_string();
        for panel in dashboard["panels"].as_array_mut().into_iter().flatten() {
            let own = panel["tabId"].as_str().unwrap_or("").to_string();
            let own = if own != "*" && !current.iter().any(|tab| tab["id"] == json!(own)) { first.clone() } else { own };
            let Some(object) = panel.as_object_mut() else { continue };
            if own == "*" && !tabs.is_empty() || tabs.iter().any(|tab| tab["id"] == json!(own)) { object.insert("tabId".into(), json!(own)); }
            else { object.remove("tabId"); }
        }
        if tabs.is_empty() { dashboard.as_object_mut().expect("dashboard object").remove("tabs"); }
        else { dashboard["tabs"] = json!(tabs); }
        Ok(json!({ "dashboardId": id, "tabs": tabs, "note": "Panels of a removed tab are now on the first tab. Move one with bitools_update_panel and tab." }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

fn copy_dashboard(source: &Value, title: Option<&str>, order: usize) -> Value {
    let mut copy = source.clone();
    copy["id"] = json!(uid("dashboard"));
    copy["title"] = json!(title.map(str::to_string).unwrap_or_else(|| format!("{} (copy)", source["title"].as_str().unwrap_or("Untitled"))));
    copy["order"] = json!(order);
    for panel in copy["panels"].as_array_mut().into_iter().flatten() { panel["id"] = json!(uid("panel")); }
    copy
}

pub fn duplicate_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let title = optional_str(args, "title");
    if title.is_some_and(|title| title.chars().count() > 200) { return tool_text("Title is too long (max 200 characters).", true); }
    match mutate_state(|state| {
        let Some(source) = dashboards(state).iter().find(|dashboard| dashboard["id"] == json!(id)) else {
            return Err(format!("Dashboard not found: {id}"));
        };
        let copy = copy_dashboard(source, title, dashboards(state).len() + 1);
        let copy_id = copy["id"].as_str().unwrap_or("").to_string();
        if let Some(values) = state["filterValues"].get(&id).filter(|values| values.is_object()).cloned() { state["filterValues"][copy_id.as_str()] = values; }
        dashboards_mut(state).push(copy.clone());
        Ok(json!({
            "dashboardId": copy_id, "title": copy["title"],
            "panels": copy["panels"].as_array().into_iter().flatten().map(|panel| json!({ "id": panel["id"], "title": panel["title"] })).collect::<Vec<_>>()
        }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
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
        if !folder_id.is_empty() && !folders(state).iter().any(|folder| folder["id"] == json!(folder_id)) {
            return Err(format!("Folder not found: {folder_id}. See bitools_list_folders."));
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tabs_keep_their_id_by_title() {
        let current = [json!({ "id": "t1", "title": "Summary" }), json!({ "id": "t2", "title": "Detail" })];
        let tabs = merge_tabs(&current, &[json!("detail"), json!({ "id": "t1", "title": "Overview" }), json!("New")]).unwrap();
        assert_eq!((&tabs[0]["id"], &tabs[1]["id"], &tabs[1]["title"]), (&json!("t2"), &json!("t1"), &json!("Overview")));
        assert!(merge_tabs(&current, &[]).unwrap().is_empty());
        assert!(merge_tabs(&current, &[json!("One")]).is_err());
        assert!(merge_tabs(&current, &[json!("A"), json!("a")]).is_err());
    }

    #[test]
    fn a_copied_dashboard_has_its_own_ids() {
        let source = json!({ "id": "d1", "title": "Sales", "order": 1, "tabs": [{ "id": "t1" }], "panels": [{ "id": "p1", "tabId": "t1" }] });
        let copy = copy_dashboard(&source, None, 9);
        assert_eq!((&copy["title"], &copy["order"], &copy["panels"][0]["tabId"]), (&json!("Sales (copy)"), &json!(9), &json!("t1")));
        assert!(copy["id"] != source["id"] && copy["panels"][0]["id"] != json!("p1"));
    }

    #[test]
    fn an_export_takes_only_the_metrics_it_uses() {
        let metrics = [json!({ "id": "m1" }), json!({ "id": "m2" })];
        assert_eq!(used_metrics(&metrics, &json!({ "panels": [{ "config": { "metric": "m2" } }, {}] })), vec![&metrics[1]]);
    }
}
