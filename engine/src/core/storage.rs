use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::core::history;

static SEQUENCE: AtomicU64 = AtomicU64::new(0);
static STATE_LOCK: Mutex<()> = Mutex::new(());

pub fn storage_path() -> PathBuf {
    let dir = std::env::var("DBX_PLUGIN_DATA_DIR").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(dir).join("ui-storage.json")
}

/// Return storage as the UI sees it: the state always lives under `dashboard`.
fn normalize_raw(mut raw: Value) -> Value {
    if let Some(state) = assemble_chunks(&raw) {
        raw["dashboard"] = state;
        return raw;
    }
    // Older sidecars wrote the state at the root, where the UI cannot find it.
    if raw.get("dashboard").is_none() && raw.get("dashboards").is_some() {
        return json!({ "dashboard": raw });
    }
    raw
}

fn assemble_chunks(raw: &Value) -> Option<Value> {
    let count = raw.get("dashboard:meta")?.get("count")?.as_u64().filter(|count| *count > 0)?;
    let mut text = String::new();
    for index in 0..count {
        text.push_str(raw.get(format!("dashboard:chunk:{index}"))?.as_str()?);
    }
    serde_json::from_str::<Value>(&text).ok()
}

pub fn read_raw() -> Value {
    let Ok(text) = fs::read_to_string(storage_path()) else { return json!({ "dashboard": default_state() }) };
    if let Ok(value) = serde_json::from_str::<Value>(&text) {
        return normalize_raw(value);
    }
    // Tolerate trailing garbage from an older interrupted write.
    let mut stream = serde_json::Deserializer::from_str(&text).into_iter::<Value>();
    if let Some(Ok(value)) = stream.next() {
        return normalize_raw(value);
    }
    json!({ "dashboard": default_state() })
}

/// False when the file has content that is not JSON; `read_raw` then shows an empty state.
fn file_is_readable() -> bool {
    match fs::read_to_string(storage_path()) {
        Ok(text) => text.trim().is_empty()
            || matches!(serde_json::Deserializer::from_str(&text).into_iter::<Value>().next(), Some(Ok(_))),
        Err(error) => error.kind() == std::io::ErrorKind::NotFound,
    }
}

/// False when the state is split into chunks that do not fit together, for
/// example while the workbench is writing them. Saving then would lose data.
fn is_readable(raw: &Value) -> bool {
    let chunked = raw.pointer("/dashboard:meta/count").and_then(Value::as_u64).unwrap_or(0) > 0;
    !chunked || assemble_chunks(raw).is_some()
}

pub fn save_raw(raw: &Value) -> Result<(), String> {
    // A UI chunked save is superseded once the sidecar writes a plain state.
    let mut raw = raw.clone();
    if let Some(object) = raw.as_object_mut() {
        object.retain(|key, _| !key.starts_with("dashboard:chunk:") && key != "dashboard:meta");
    }
    let text = serde_json::to_string_pretty(&raw).map_err(|error| error.to_string())?;
    write_atomic(&storage_path(), &text)
}

/// Writes a complete temp file first, then renames it: readers never observe
/// a half-written JSON document.
pub fn write_atomic(path: &Path, text: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temp = path.with_file_name(format!(
        ".{}.tmp-{}-{}",
        path.file_name().and_then(|name| name.to_str()).unwrap_or("ui-storage.json"),
        std::process::id(),
        sequence
    ));
    fs::write(&temp, text).map_err(|error| error.to_string())?;
    if let Err(error) = fs::rename(&temp, path) {
        let _ = fs::remove_file(&temp);
        return Err(error.to_string());
    }
    Ok(())
}

pub fn default_state() -> Value {
    json!({
        "folders": [],
        "dashboards": [],
        "activeDashboardId": "",
        "filterValues": {},
        "collapsedFolderIds": [],
        "refreshIntervalMs": 30000,
        "metrics": []
    })
}

pub fn ensure_defaults(state: &mut Value) {
    if !state.is_object() {
        *state = default_state();
        return;
    }
    if let Some(defaults) = default_state().as_object() {
        for (key, value) in defaults {
            if state.get(key).is_none() {
                state[key] = value.clone();
            }
        }
    }
    if state.get("dashboards").and_then(Value::as_array).is_none() {
        state["dashboards"] = json!([]);
    }
    if state.get("folders").and_then(Value::as_array).is_none() {
        state["folders"] = json!([]);
    }
}

fn change_state<F>(raw: &mut Value, change: F) -> Result<Value, String>
where
    F: FnOnce(&mut Value) -> Result<Value, String>,
{
    if !raw.is_object() {
        *raw = json!({});
    }
    let state = &mut raw["dashboard"];
    ensure_defaults(state);
    change(state)
}

pub fn mutate_state<F>(change: F) -> Result<Value, String>
where
    F: FnOnce(&mut Value) -> Result<Value, String>,
{
    let _guard = STATE_LOCK.lock().map_err(|error| format!("storage lock unavailable: {error}"))?;
    let mut raw = read_raw();
    if !is_readable(&raw) || !file_is_readable() {
        return Err("The saved dashboards cannot be read right now, so nothing was changed. Try again in a moment.".to_string());
    }
    let before = raw.get("dashboard").cloned().unwrap_or_else(default_state);
    let result = change_state(&mut raw, change)?;
    save_raw(&raw)?;
    history::record_changes(&before, &raw["dashboard"]);
    Ok(result)
}

pub fn dashboards(state: &Value) -> &[Value] {
    state.get("dashboards").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

pub fn dashboards_mut(state: &mut Value) -> &mut Vec<Value> {
    state["dashboards"].as_array_mut().expect("dashboards array ensured")
}

pub fn folders(state: &Value) -> &[Value] {
    state.get("folders").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

pub fn folders_mut(state: &mut Value) -> &mut Vec<Value> {
    state["folders"].as_array_mut().expect("folders array ensured")
}

pub fn find_dashboard_mut<'a>(state: &'a mut Value, id: &str) -> Option<&'a mut Value> {
    dashboards_mut(state)
        .iter_mut()
        .find(|dashboard| dashboard.get("id").and_then(Value::as_str) == Some(id))
}

pub fn uid(prefix: &str) -> String {
    let millis = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_millis();
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    format!("{prefix}-{millis}-{sequence}")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rename_first(raw: &mut Value) {
        change_state(raw, |state| {
            state["dashboards"][0]["title"] = json!("Renamed");
            Ok(json!(null))
        })
        .unwrap();
    }

    #[test]
    fn chunked_state_stays_under_the_dashboard_key() {
        let text = json!({ "dashboards": [{ "id": "d1", "title": "Big" }] }).to_string();
        let (head, tail) = text.split_at(10);
        let mut raw = normalize_raw(json!({
            "dashboard": { "dashboards": [] },
            "dashboard:meta": { "count": 2 },
            "dashboard:chunk:0": head,
            "dashboard:chunk:1": tail
        }));
        rename_first(&mut raw);
        assert_eq!(raw["dashboard"]["dashboards"][0]["title"], json!("Renamed"));
        assert!(raw.get("dashboards").is_none());
    }

    #[test]
    fn root_level_state_is_moved_under_the_dashboard_key() {
        let mut raw = normalize_raw(json!({ "dashboards": [{ "id": "d1", "title": "Old" }] }));
        rename_first(&mut raw);
        assert_eq!(raw["dashboard"]["dashboards"][0]["title"], json!("Renamed"));
    }

    #[test]
    fn broken_chunks_are_not_writable() {
        let raw = |head: &str| json!({ "dashboard:meta": { "count": 2 }, "dashboard:chunk:0": head, "dashboard:chunk:1": "[]}" });
        assert!(is_readable(&raw("{\"dashboards\":")));
        assert!(!is_readable(&raw("{\"dashboards\"")));
        assert!(is_readable(&json!({ "dashboard": {} })));
    }

    #[test]
    fn retired_chunks_are_ignored() {
        let raw = normalize_raw(json!({
            "dashboard": { "dashboards": [{ "id": "new" }] },
            "dashboard:meta": { "count": 0 }
        }));
        assert_eq!(raw["dashboard"]["dashboards"][0]["id"], json!("new"));
    }

    #[test]
    fn first_write_creates_a_wrapped_state() {
        let mut raw = json!({});
        change_state(&mut raw, |state| Ok(state["dashboards"].clone())).unwrap();
        assert_eq!(raw["dashboard"]["dashboards"], json!([]));
    }
}
