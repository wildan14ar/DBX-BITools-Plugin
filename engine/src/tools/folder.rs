use serde_json::{json, Value};

use crate::core::storage::{
    dashboards, dashboards_mut, folders, folders_mut, mutate_state, read_raw, uid,
};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

pub fn list_folders() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let items = folders(state);
    let order = format!("Sidebar, from top to bottom:\n{}", tree(state).join("\n"));
    if items.is_empty() {
        return tool_text(&format!("No folders saved yet.\n\n{order}"), false);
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
    tool_text(&format!("{}\n\n{order}", lines.join("\n")), false)
}

fn text<'a>(item: &'a Value, key: &str) -> &'a str {
    item.get(key).and_then(Value::as_str).unwrap_or("")
}

/// What is at the root, in the order of the sidebar; `order` counts only there.
fn root_ids(state: &Value) -> Vec<String> {
    let mut items: Vec<&Value> = folders(state).iter().filter(|item| text(item, "parentId").is_empty())
        .chain(dashboards(state).iter().filter(|item| text(item, "folderId").is_empty())).collect();
    items.sort_by(|a, b| a["order"].as_f64().unwrap_or(0.0).total_cmp(&b["order"].as_f64().unwrap_or(0.0)));
    items.iter().map(|item| text(item, "id").to_string()).collect()
}

fn tree(state: &Value) -> Vec<String> {
    fn folder(state: &Value, item: &Value, depth: usize, lines: &mut Vec<String>) {
        let pad = "  ".repeat(depth);
        lines.push(format!("{pad}- folder {} [{}]", text(item, "name"), text(item, "id")));
        for dashboard in dashboards(state).iter().filter(|dashboard| text(dashboard, "folderId") == text(item, "id")) {
            lines.push(format!("{pad}  - {} [{}]", text(dashboard, "title"), text(dashboard, "id")));
        }
        if depth < 20 { for inner in folders(state).iter().filter(|inner| text(inner, "parentId") == text(item, "id")) { folder(state, inner, depth + 1, lines); } }
    }
    let mut lines = Vec::new();
    for id in root_ids(state) {
        if let Some(item) = folders(state).iter().find(|item| text(item, "id") == id) { folder(state, item, 0, &mut lines); }
        else if let Some(item) = dashboards(state).iter().find(|item| text(item, "id") == id) { lines.push(format!("- {} [{id}]", text(item, "title"))); }
    }
    lines
}

/// Puts a folder or dashboard in a folder ("" is the root), and next to another item when asked.
fn relocate(state: &mut Value, list: &str, id: &str, target: Option<&str>, before: Option<&str>, after: Option<&str>) -> Result<Value, String> {
    let (kind, parent_key) = if list == "folders" { ("Folder", "parentId") } else { ("Dashboard", "folderId") };
    if before.is_some() && after.is_some() { return Err("Pass beforeId or afterId, not both.".to_string()); }
    let old = state[list].as_array().into_iter().flatten().find(|item| text(item, "id") == id).map(|item| text(item, parent_key).to_string())
        .ok_or_else(|| format!("{kind} not found: {id}"))?;
    let place = match before.or(after) {
        Some(anchor) if anchor == id => return Err("An item cannot be placed next to itself.".to_string()),
        Some(anchor) => Some([("folders", "parentId"), ("dashboards", "folderId")].iter()
            .find_map(|(other, key)| state[*other].as_array().into_iter().flatten().find(|item| text(item, "id") == anchor).map(|item| (anchor, *other, text(item, key).to_string())))
            .ok_or_else(|| format!("Folder or dashboard not found: {anchor}"))?),
        None => None,
    };
    let parent = target.map(str::to_string).or(place.as_ref().map(|(_, _, parent)| parent.clone())).unwrap_or_default();
    if !parent.is_empty() && !folders(state).iter().any(|folder| text(folder, "id") == parent) { return Err(format!("Folder not found: {parent}")); }
    if list == "folders" {
        let (mut cursor, mut steps) = (parent.clone(), 0);
        while !cursor.is_empty() && steps < 1000 {
            if cursor == id { return Err("A folder cannot move into itself or a folder inside it.".to_string()); }
            cursor = folders(state).iter().find(|folder| text(folder, "id") == cursor).map(|folder| text(folder, "parentId").to_string()).unwrap_or_default();
            steps += 1;
        }
    }
    if let Some((anchor, other, home)) = &place {
        if *home != parent { return Err(format!("{anchor} is not in that folder.")); }
        if !parent.is_empty() && *other != list { return Err("Inside a folder, dashboards come before folders; name an item of the same kind.".to_string()); }
    }
    let mut root: Vec<String> = root_ids(state).into_iter().filter(|item| item != id).collect();
    let items = state[list].as_array_mut().expect("item found above");
    let from = items.iter().position(|item| text(item, "id") == id).expect("item found above");
    items[from][parent_key] = json!(parent);
    match &place {
        Some((anchor, _, _)) if !parent.is_empty() => {
            let item = items.remove(from);
            let at = items.iter().position(|item| text(item, "id") == *anchor).expect("anchor found above") + usize::from(after.is_some());
            items.insert(at, item);
        }
        None if !parent.is_empty() || old == parent => {}
        _ => {
            let at = place.as_ref().and_then(|(anchor, _, _)| root.iter().position(|item| item == anchor)).map(|at| at + usize::from(after.is_some())).unwrap_or(root.len());
            root.insert(at, id.to_string());
            for name in ["folders", "dashboards"] {
                for item in state[name].as_array_mut().into_iter().flatten() {
                    if let Some(rank) = root.iter().position(|root| root == text(item, "id")) { item["order"] = json!(rank + 1); }
                }
            }
        }
    }
    Ok(json!({ "moved": id, "folderId": parent, "sidebar": tree(state) }))
}

fn move_item(args: &Value, list: &str, id_key: &str, parent_key: &str) -> Value {
    let id = match required_str(args, id_key) { Ok(value) => value, Err(e) => return tool_text(&e, true) };
    // An empty text is the root; leaving it out follows the item next to it.
    let target = args.get(parent_key).and_then(Value::as_str).map(str::trim);
    match mutate_state(|state| relocate(state, list, id, target, optional_str(args, "beforeId"), optional_str(args, "afterId"))) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn move_folder(args: &Value) -> Value { move_item(args, "folders", "folderId", "parentId") }
pub fn move_dashboard(args: &Value) -> Value { move_item(args, "dashboards", "dashboardId", "folderId") }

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

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> Value {
        json!({
            "folders": [{ "id": "f1", "name": "Sales", "parentId": "", "order": 2 }, { "id": "f2", "name": "Old", "parentId": "f1", "order": 1 }, { "id": "f3", "name": "HR", "parentId": "f1", "order": 1 }],
            "dashboards": [{ "id": "a", "title": "A", "folderId": "", "order": 1 }, { "id": "b", "title": "B", "folderId": "f1", "order": 9 }, { "id": "c", "title": "C", "folderId": "f1", "order": 3 }]
        })
    }
    fn ids(state: &Value) -> String {
        tree(state).iter().map(|line| line.split(['[', ']']).nth(1).unwrap()).collect::<Vec<_>>().join(" ")
    }

    #[test]
    fn items_go_next_to_others() {
        let mut state = state();
        assert_eq!(ids(&state), "a f1 b c f2 f3");
        relocate(&mut state, "dashboards", "c", None, Some("b"), None).unwrap();
        relocate(&mut state, "folders", "f2", None, None, Some("f3")).unwrap();
        assert_eq!(ids(&state), "a f1 c b f3 f2");
        relocate(&mut state, "folders", "f1", None, Some("a"), None).unwrap();
        assert_eq!(ids(&state), "f1 c b f3 f2 a");
        relocate(&mut state, "dashboards", "b", None, None, Some("f1")).unwrap();
        assert_eq!(ids(&state), "f1 c f3 f2 b a");
        relocate(&mut state, "folders", "f3", Some(""), None, None).unwrap();
        assert_eq!(ids(&state), "f1 c f2 b a f3");
        relocate(&mut state, "dashboards", "a", Some("f2"), None, None).unwrap();
        assert_eq!(ids(&state), "f1 c f2 a b f3");
    }

    #[test]
    fn impossible_moves_change_nothing() {
        let mut state = state();
        let before = state.clone();
        for (list, id, target, next) in [
            ("folders", "f1", Some("f2"), None), ("folders", "f1", Some("f1"), None), ("folders", "f1", None, Some("f2")), ("folders", "x", None, None), ("dashboards", "a", Some("x"), None),
            ("dashboards", "a", None, Some("a")), ("dashboards", "a", None, Some("x")), ("dashboards", "a", Some(""), Some("b")), ("dashboards", "a", None, Some("f2")),
        ] { assert!(relocate(&mut state, list, id, target, next, None).is_err(), "{id} {next:?}"); }
        assert_eq!(state, before);
    }
}
