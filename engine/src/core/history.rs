//! Earlier versions of dashboards, one file per dashboard next to ui-storage.json.
//! DBX limits plugin storage to 1 MiB, so they cannot live there.
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::core::storage::{dashboards, storage_path, uid, write_atomic};

const MAX_VERSIONS: usize = 20;
/// An assistant builds a dashboard in many small calls; they count as one change.
const AI_SESSION_MS: u64 = 10 * 60 * 1000;

fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis() as u64
}

fn folder() -> PathBuf {
    storage_path().with_file_name("history")
}

fn file(dashboard_id: &str) -> PathBuf {
    let name: String = dashboard_id.chars().take(120)
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '_' }).collect();
    folder().join(format!("{name}.json"))
}

fn id_of(dashboard: &Value) -> &str {
    dashboard.get("id").and_then(Value::as_str).unwrap_or("")
}

fn read(path: PathBuf) -> Vec<Value> {
    fs::read_to_string(path).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

fn content(dashboard: &Value) -> [Option<&Value>; 3] {
    [dashboard.get("title"), dashboard.get("panels"), dashboard.get("tabs")]
}

/// Adds the version that a change replaced. Returns false when nothing had to be written.
fn push(versions: &mut Vec<Value>, dashboard: &Value, source: &str, now: u64) -> bool {
    if let Some(last) = versions.last_mut() {
        let recent = now.saturating_sub(last.get("until").and_then(Value::as_u64).unwrap_or(0)) < AI_SESSION_MS;
        if source == "ai" && last.get("source") == Some(&json!("ai")) && recent {
            last["until"] = json!(now);
            return true;
        }
        if last.get("dashboard").map(content) == Some(content(dashboard)) { return false; }
    }
    versions.push(json!({ "id": uid("version"), "savedAt": now, "until": now, "source": source, "dashboard": dashboard }));
    let extra = versions.len().saturating_sub(MAX_VERSIONS);
    versions.drain(..extra);
    true
}

/// Keeps a version on its own, also in the middle of a series of AI changes.
pub fn keep(dashboard: &Value) -> Result<(), String> {
    let path = file(id_of(dashboard));
    let mut versions = read(path.clone());
    if let Some(last) = versions.last_mut() { last["until"] = json!(0); }
    if !push(&mut versions, dashboard, "ai", now()) { return Ok(()); }
    write_atomic(&path, &serde_json::to_string(&versions).map_err(|error| error.to_string())?)
}

pub fn record(dashboard: &Value, source: &str) -> Result<(), String> {
    let id = id_of(dashboard);
    if id.is_empty() { return Err("Missing dashboard id".to_string()); }
    let path = file(id);
    let mut versions = read(path.clone());
    if !push(&mut versions, dashboard, source, now()) { return Ok(()); }
    write_atomic(&path, &serde_json::to_string(&versions).map_err(|error| error.to_string())?)
}

/// Dashboards that a tool changed or deleted, as they were before.
fn replaced<'a>(before: &'a Value, after: &Value) -> Vec<&'a Value> {
    dashboards(before).iter().filter(|old| {
        let has_panels = old.get("panels").and_then(Value::as_array).is_some_and(|panels| !panels.is_empty());
        let next = dashboards(after).iter().find(|item| id_of(item) == id_of(old));
        has_panels && next.map(content) != Some(content(old))
    }).collect()
}

/// Best effort: a failing history must not undo a change that is already saved.
pub fn record_changes(before: &Value, after: &Value) {
    for dashboard in replaced(before, after) {
        let _ = record(dashboard, "ai");
    }
}

pub fn list() -> Value {
    let mut versions: Vec<Value> = fs::read_dir(folder()).into_iter().flatten().flatten()
        .filter(|entry| entry.path().extension().is_some_and(|extension| extension == "json"))
        .flat_map(|entry| read(entry.path()))
        .map(|version| json!({
            "id": version["id"],
            "dashboardId": version["dashboard"]["id"],
            "title": version["dashboard"]["title"],
            "panels": version["dashboard"]["panels"].as_array().map(Vec::len).unwrap_or(0),
            "savedAt": version["savedAt"],
            "source": version["source"]
        }))
        .collect();
    versions.sort_by_key(|version| std::cmp::Reverse(version["savedAt"].as_u64().unwrap_or(0)));
    json!({ "versions": versions })
}

pub fn get(dashboard_id: &str, version_id: &str) -> Option<Value> {
    read(file(dashboard_id)).into_iter()
        .find(|version| version["id"] == json!(version_id) && version["dashboard"]["id"] == json!(dashboard_id))
        .map(|version| json!({ "dashboard": version["dashboard"] }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dashboard(title: &str) -> Value {
        json!({ "id": "d1", "title": title, "panels": [{ "id": "p1" }] })
    }

    #[test]
    fn one_ai_session_keeps_the_version_before_it() {
        let mut versions = Vec::new();
        push(&mut versions, &dashboard("start"), "ai", 1_000_000);
        push(&mut versions, &dashboard("step 1"), "ai", 1_500_000);
        push(&mut versions, &dashboard("step 2"), "ai", 2_000_000);
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0]["dashboard"]["title"], json!("start"));
        push(&mut versions, &dashboard("much later"), "ai", 9_000_000);
        push(&mut versions, &dashboard("mine"), "you", 9_000_001);
        push(&mut versions, &dashboard("after mine"), "ai", 9_000_002);
        assert_eq!(versions.len(), 4);
    }

    #[test]
    fn equal_versions_are_kept_once_and_old_ones_dropped() {
        let mut versions = Vec::new();
        assert!(push(&mut versions, &dashboard("same"), "you", 1));
        assert!(!push(&mut versions, &dashboard("same"), "you", 2));
        for index in 0..30 { push(&mut versions, &dashboard(&index.to_string()), "you", 3); }
        assert_eq!(versions.len(), MAX_VERSIONS);
        assert_eq!(versions.last().unwrap()["dashboard"]["title"], json!("29"));
    }

    #[test]
    fn only_changed_or_deleted_dashboards_are_recorded() {
        let state = |items: Value| json!({ "dashboards": items });
        let mut other = dashboard("Other");
        other["id"] = json!("d2");
        let before = state(json!([dashboard("A"), other]));
        let mut moved = dashboard("A");
        moved["folderId"] = json!("f1");
        assert_eq!(replaced(&before, &state(json!([moved]))), vec![&other]);
        assert_eq!(replaced(&before, &state(json!([dashboard("B"), other]))), vec![&dashboard("A")]);
    }

    #[test]
    fn dashboard_ids_cannot_leave_the_history_folder() {
        assert_eq!(file("../../etc/x").file_name().unwrap(), "______etc_x.json");
    }
}
