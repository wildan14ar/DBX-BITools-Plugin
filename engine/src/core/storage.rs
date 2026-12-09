use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

static SEQUENCE: AtomicU64 = AtomicU64::new(0);
static STATE_LOCK: Mutex<()> = Mutex::new(());

pub fn storage_path() -> PathBuf {
    let dir = std::env::var("DBX_PLUGIN_DATA_DIR").unwrap_or_else(|_| ".".to_string());
    PathBuf::from(dir).join("ui-storage.json")
}

pub fn read_raw() -> Value {
    let Ok(text) = fs::read_to_string(storage_path()) else { return default_state() };
    if let Ok(value) = serde_json::from_str::<Value>(&text) {
        return value;
    }
    // Tolerate trailing garbage from an older interrupted write.
    let mut stream = serde_json::Deserializer::from_str(&text).into_iter::<Value>();
    if let Some(Ok(value)) = stream.next() {
        return value;
    }
    default_state()
}

pub fn save_raw(raw: &Value) -> Result<(), String> {
    let path = storage_path();
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }
    let text = serde_json::to_string_pretty(raw).map_err(|error| error.to_string())?;
    // Write a complete temp file first, then rename atomically: readers never
    // observe a half-written JSON document.
    let sequence = SEQUENCE.fetch_add(1, Ordering::Relaxed);
    let temp = path.with_file_name(format!(
        ".{}.tmp-{}-{}",
        path.file_name().and_then(|name| name.to_str()).unwrap_or("ui-storage.json"),
        std::process::id(),
        sequence
    ));
    fs::write(&temp, &text).map_err(|error| error.to_string())?;
    if let Err(error) = fs::rename(&temp, &path) {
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
        "refreshIntervalMs": 30000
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

pub fn mutate_state<F>(change: F) -> Result<Value, String>
where
    F: FnOnce(&mut Value) -> Result<Value, String>,
{
    let _guard = STATE_LOCK.lock().map_err(|error| format!("storage lock unavailable: {error}"))?;
    let mut raw = read_raw();
    let wrapped = raw.get("dashboard").is_some();
    let state = if wrapped { raw.get_mut("dashboard").unwrap() } else { &mut raw };
    ensure_defaults(state);
    let result = change(state)?;
    save_raw(&raw)?;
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
