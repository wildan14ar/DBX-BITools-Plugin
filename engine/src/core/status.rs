//! How each panel's last run went, reported by the workbench: only it can query DBX.
//! Holds column names and row counts, never the rows.
use std::collections::hash_map::DefaultHasher;
use std::fs;
use std::hash::{Hash, Hasher};
use std::path::PathBuf;
use std::sync::Mutex;

use serde_json::{json, Map, Value};

use crate::core::storage::{storage_path, write_atomic};

const MAX_RUNS: usize = 2000;
static LOCK: Mutex<()> = Mutex::new(());

fn file() -> PathBuf {
    storage_path().with_file_name("panel-status.json")
}

fn read() -> Map<String, Value> {
    fs::read_to_string(file()).ok().and_then(|text| serde_json::from_str(&text).ok()).unwrap_or_default()
}

/// Changes when the panel asks something else than it did in the reported run.
fn fingerprint(sql: &str, connection: &str, diagram: &str) -> String {
    let mut hasher = DefaultHasher::new();
    (sql, connection.to_lowercase()).hash(&mut hasher);
    if !diagram.is_empty() { diagram.hash(&mut hasher); }
    format!("{:016x}", hasher.finish())
}

fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value.get(key).and_then(Value::as_str).unwrap_or("")
}

fn add(runs: &mut Map<String, Value>, reported: &[Value]) {
    for run in reported {
        let (dashboard, panel) = (text(run, "dashboardId"), text(run, "panelId"));
        if dashboard.is_empty() || panel.is_empty() { continue; }
        let mut kept = json!({ "asked": fingerprint(text(run, "sql"), text(run, "connection"), text(run, "diagram")) });
        for key in ["at", "error", "rows", "columns", "truncated", "elapsedMs"] {
            if let Some(value) = run.get(key).filter(|value| !value.is_null()) { kept[key] = value.clone(); }
        }
        if let Some(value) = run.get("waitingFor").filter(|value| value.is_string()) { kept["waitingFor"] = value.clone(); }
        runs.insert(format!("{dashboard}/{panel}"), kept);
    }
    if runs.len() > MAX_RUNS {
        let mut ages: Vec<(u64, String)> = runs.iter().map(|(key, run)| (run["at"].as_u64().unwrap_or(0), key.clone())).collect();
        ages.sort();
        for (_, key) in ages.iter().take(runs.len() - MAX_RUNS) { runs.remove(key); }
    }
}

pub fn report(params: &Value) -> Result<(), String> {
    let reported = params.get("runs").and_then(Value::as_array).ok_or("Missing runs")?;
    let _guard = LOCK.lock().map_err(|error| error.to_string())?;
    let mut runs = read();
    add(&mut runs, reported);
    write_atomic(&file(), &serde_json::to_string(&runs).map_err(|error| error.to_string())?)
}

/// Whether a text has a `{column}` placeholder; the workbench fills those from the panel's query.
pub fn has_placeholders(content: &str) -> bool {
    content.split('{').skip(1).any(|rest| rest.find(['{', '}']).is_some_and(|end| end > 0 && rest[end..].starts_with('}')))
}

/// Whether a Mermaid diagram has a `${column}` placeholder.
pub fn fills_diagram(diagram: &str) -> bool {
    diagram.split("${").skip(1).any(|rest| rest.find(['{', '}']).is_some_and(|end| end > 0 && rest[end..].starts_with('}')))
}

/// Text without placeholders has no query, and neither has a filter with only dates, numbers, text or fixed options.
fn has_query(panel: &Value) -> bool {
    match text(panel, "chartType") {
        "text" => has_placeholders(panel.pointer("/config/content").and_then(Value::as_str).unwrap_or("")),
        "filter" => panel.pointer("/config/filters").and_then(Value::as_array).into_iter().flatten().any(|filter| {
            let listed = filter.get("options").and_then(Value::as_array).is_some_and(|options| !options.is_empty());
            !listed && !["date_range", "number_range", "text_contains"].contains(&text(filter, "type"))
        }),
        _ => true,
    }
}

fn describe(panel: &Value, run: Option<&Value>) -> Value {
    let mut status = json!({ "panelId": panel["id"], "title": panel["title"], "chartType": panel["chartType"] });
    if !has_query(panel) {
        status["state"] = json!("no_query");
        return status;
    }
    let Some(run) = run else {
        status["state"] = json!("not_loaded");
        return status;
    };
    // A diagram can fail by itself, so a change to its text counts as well.
    let diagram = panel.pointer("/config/diagram").and_then(Value::as_str).filter(|_| text(panel, "chartType") == "mermaid").unwrap_or("");
    if run["asked"] != json!(fingerprint(text(panel, "sql"), text(panel, "targetConnection"), diagram)) {
        status["state"] = json!("changed_since_last_run");
        return status;
    }
    if let Some(filter) = run.get("waitingFor") {
        status["state"] = json!("waiting_for_filter");
        status["waitingFor"] = filter.clone();
        return status;
    }
    status["state"] = json!(if run.get("error").is_some() { "error" } else if run["rows"] == json!(0) { "empty" } else { "ok" });
    for key in ["at", "error", "rows", "columns", "truncated", "elapsedMs"] {
        if let Some(value) = run.get(key) { status[key] = value.clone(); }
    }
    status
}

/// The state of every panel of a dashboard, with the ones that need attention counted.
pub fn of_dashboard(dashboard: &Value, panel_id: Option<&str>) -> Value {
    summarize(dashboard, panel_id, &read())
}

fn summarize(dashboard: &Value, panel_id: Option<&str>, runs: &Map<String, Value>) -> Value {
    let id = text(dashboard, "id");
    let panels: Vec<Value> = dashboard.get("panels").and_then(Value::as_array).into_iter().flatten()
        .filter(|panel| panel_id.is_none_or(|wanted| text(panel, "id") == wanted))
        .map(|panel| describe(panel, runs.get(&format!("{id}/{}", text(panel, "id")))))
        .collect();
    let mut summary = Map::new();
    for panel in &panels {
        let count = summary.entry(text(panel, "state").to_string()).or_insert(json!(0));
        *count = json!(count.as_u64().unwrap_or(0) + 1);
    }
    json!({ "dashboardId": id, "title": dashboard["title"], "summary": summary, "panels": panels })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_filters_that_list_values_from_sql_have_a_query() {
        let filter = |config: Value| has_query(&json!({ "chartType": "filter", "config": { "filters": [config] } }));
        assert!(filter(json!({ "type": "enum", "options": [] })));
        assert!(!filter(json!({ "type": "enum", "options": ["a"] })));
        assert!(!filter(json!({ "type": "date_range" })));
    }

    #[test]
    fn a_diagram_reports_how_drawing_went_and_when_its_text_changed() {
        assert!(fills_diagram("a[\"${name}\"]"));
        assert!(!fills_diagram("a{x} --> b{{y}} ${"));
        let panel = |diagram: &str| json!({ "id": "m", "chartType": "mermaid", "sql": "", "config": { "diagram": diagram } });
        let mut runs = Map::new();
        assert_eq!(describe(&panel("pie"), None)["state"], json!("not_loaded"));
        add(&mut runs, &[json!({ "dashboardId": "d", "panelId": "m", "sql": "", "connection": "", "diagram": "pie", "at": 1 })]);
        assert_eq!(describe(&panel("pie"), runs.get("d/m"))["state"], json!("ok"));
        assert_eq!(describe(&panel("gantt"), runs.get("d/m"))["state"], json!("changed_since_last_run"));
        add(&mut runs, &[json!({ "dashboardId": "d", "panelId": "m", "sql": "", "connection": "", "diagram": "gantt", "at": 2, "error": "Error at line 2" })]);
        let failed = describe(&panel("gantt"), runs.get("d/m"));
        assert_eq!((&failed["state"], &failed["error"]), (&json!("error"), &json!("Error at line 2")));
    }

    #[test]
    fn only_text_with_placeholders_has_a_query() {
        let note = |content: &str| has_query(&json!({ "chartType": "text", "config": { "content": content } }));
        assert!(note("Total {total} orang"));
        assert!(note("a {{b} c"));
        assert!(!note("Tanpa angka"));
        assert!(!note("kosong {} dan { terbuka"));
        assert!(!has_query(&json!({ "chartType": "text" })));
    }

    #[test]
    fn a_run_counts_only_for_the_query_it_ran() {
        let panel = |sql: &str| json!({ "id": "p1", "chartType": "bar", "title": "Sales", "sql": sql, "targetConnection": "Gold" });
        let dashboard = |sql: &str| json!({ "id": "d1", "panels": [panel(sql), { "id": "t", "chartType": "text" }, { "id": "new", "chartType": "kpi", "sql": "x" }] });
        let mut runs = Map::new();
        add(&mut runs, &[json!({ "dashboardId": "d1", "panelId": "p1", "sql": "SELECT 1", "connection": "gold", "at": 5, "rows": 1000, "truncated": true })]);
        let now = summarize(&dashboard("SELECT 1"), None, &runs);
        assert_eq!(now["summary"], json!({ "ok": 1, "no_query": 1, "not_loaded": 1 }));
        assert_eq!(now["panels"][0]["truncated"], json!(true));
        assert!(!now.to_string().contains("asked"));
        let changed = summarize(&dashboard("SELECT 2"), Some("p1"), &runs);
        assert_eq!(changed["summary"], json!({ "changed_since_last_run": 1 }));
        add(&mut runs, &[json!({ "dashboardId": "d1", "panelId": "p1", "sql": "SELECT 1", "connection": "Gold", "at": 6, "error": "no such column" })]);
        assert_eq!(summarize(&dashboard("SELECT 1"), Some("p1"), &runs)["panels"][0]["state"], json!("error"));
        add(&mut runs, &[json!({ "dashboardId": "d1", "panelId": "p1", "sql": "SELECT 1", "connection": "Gold", "at": 7, "waitingFor": "User" })]);
        let waiting = summarize(&dashboard("SELECT 1"), Some("p1"), &runs);
        assert_eq!((&waiting["panels"][0]["state"], &waiting["panels"][0]["waitingFor"]), (&json!("waiting_for_filter"), &json!("User")));
    }

    #[test]
    fn the_oldest_runs_are_dropped() {
        let mut runs = Map::new();
        let many: Vec<Value> = (0..MAX_RUNS + 5).map(|at| json!({ "dashboardId": "d", "panelId": format!("p{at}"), "at": at })).collect();
        add(&mut runs, &many);
        assert_eq!(runs.len(), MAX_RUNS);
        assert!(!runs.contains_key("d/p4") && runs.contains_key("d/p5"));
    }
}
