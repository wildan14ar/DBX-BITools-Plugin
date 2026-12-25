use serde_json::{json, Value};

use crate::core::history;
use crate::core::storage::{dashboards, dashboards_mut, find_dashboard_mut, folders, mutate_state};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

pub fn list_versions(args: &Value) -> Value {
    let wanted = optional_str(args, "dashboardId");
    let mut list = history::list();
    if let (Some(id), Some(versions)) = (wanted, list["versions"].as_array_mut()) {
        versions.retain(|version| version["dashboardId"] == json!(id));
    }
    list["note"] = json!("savedAt (ms) is when this version was replaced; source tells by whom. Changes an AI tool makes within ten minutes count as one version. Deleted dashboards are listed too.");
    tool_value(&list)
}

/// Puts a version in place of the dashboard, or brings a deleted dashboard back.
fn put_back(state: &mut Value, mut version: Value) -> Value {
    let id = version["id"].as_str().unwrap_or("").to_string();
    if let Some(current) = find_dashboard_mut(state, &id) {
        // Where it is in the sidebar is not part of a version.
        for key in ["folderId", "order"] { version[key] = current[key].clone(); }
        *current = version.clone();
        return version;
    }
    let folder = version["folderId"].as_str().unwrap_or("");
    if !folders(state).iter().any(|item| item["id"] == json!(folder)) { version["folderId"] = json!(""); }
    dashboards_mut(state).push(version.clone());
    version
}

pub fn restore_version(args: &Value) -> Value {
    let id = match required_str(args, "dashboardId") { Ok(value) => value, Err(e) => return tool_text(&e, true) };
    let version_id = match required_str(args, "versionId") { Ok(value) => value, Err(e) => return tool_text(&e, true) };
    let Some(version) = history::get(id, version_id) else {
        return tool_text("Version not found. List them with bitools_list_versions.", true);
    };
    match mutate_state(|state| {
        // Kept on its own, so that the restore can be undone.
        if let Some(current) = dashboards(state).iter().find(|item| item["id"] == json!(id)) { history::keep(current)?; }
        let restored = put_back(state, version["dashboard"].clone());
        Ok(json!({ "restored": restored["id"], "title": restored["title"], "panels": restored["panels"].as_array().map(Vec::len).unwrap_or(0) }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_returns_to_its_place_or_to_the_root() {
        let version = json!({ "id": "d1", "title": "Old", "folderId": "gone", "order": 1, "panels": [] });
        let mut state = json!({ "folders": [{ "id": "f1" }], "dashboards": [{ "id": "d1", "title": "New", "folderId": "f1", "order": 7, "panels": [] }] });
        put_back(&mut state, version.clone());
        assert_eq!(state["dashboards"], json!([{ "id": "d1", "title": "Old", "folderId": "f1", "order": 7, "panels": [] }]));
        let mut empty = json!({ "folders": [], "dashboards": [] });
        put_back(&mut empty, version);
        assert_eq!(empty["dashboards"][0]["folderId"], json!(""));
    }
}
