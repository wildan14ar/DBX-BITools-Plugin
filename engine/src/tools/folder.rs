use serde_json::{json, Value};

use crate::core::storage::{
    dashboards_mut, find_dashboard_mut, folders, folders_mut, mutate_state, read_raw, uid,
};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

pub fn list_folders() -> Value {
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

pub fn create_folder(args: &Value) -> Value {
    let name = match required_str(args, "name") {
        Ok(value) if value.len() <= 100 => value.to_string(),
        Ok(_) => return tool_text("Folder name is too long (max 100 characters).", true),
        Err(error) => return tool_text(&error, true),
    };
    let parent_id = optional_str(args, "parentId").unwrap_or("").to_string();
    match mutate_state(|state| {
        if !parent_id.is_empty()
            && !folders(state).iter().any(|folder| folder.get("id").and_then(Value::as_str) == Some(parent_id.as_str()))
        {
            return Err(format!("Parent folder not found: {parent_id}"));
        }
        let folder = json!({
            "id": uid("folder"),
            "name": name,
            "parentId": parent_id,
            "order": folders(state).len() + 1
        });
        folders_mut(state).push(folder.clone());
        Ok(folder)
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn rename_folder(args: &Value) -> Value {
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

pub fn delete_folder(args: &Value) -> Value {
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

pub fn move_dashboard(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let folder_id = optional_str(args, "folderId").unwrap_or("").to_string();
    match mutate_state(|state| {
        if !folder_id.is_empty()
            && !folders(state).iter().any(|folder| folder.get("id").and_then(Value::as_str) == Some(folder_id.as_str()))
        {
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
