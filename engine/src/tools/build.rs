//! Creates a whole dashboard in one call: everything is checked first, and nothing is saved unless all of it is valid.
use serde_json::{json, Map, Value};

use crate::core::storage::{dashboards, dashboards_mut, folders, mutate_state, read_raw, uid};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};
use crate::tools::mcp::chart_catalog;
use crate::tools::metric::metric_id;
use crate::tools::panel::{bi_connection, check_text, new_panel, starting_config, CHART_TYPES};
use crate::tools::settings::REFRESH_INTERVALS;

const MAX_PANELS: usize = 100;
const FILTER_TYPES: [&str; 5] = ["enum", "multi_enum", "date_range", "number_range", "text_contains"];

type Box4 = (i64, i64, i64, i64);

fn overlaps(a: Box4, b: Box4) -> bool {
    a.0 < b.0 + b.2 && b.0 < a.0 + a.2 && a.1 < b.1 + b.3 && b.1 < a.1 + a.3
}

fn default_size(chart_type: &str) -> (i64, i64) {
    match chart_type {
        "text" => (12, 2),
        "filter" => (4, 2),
        "kpi" => (3, 3),
        "table" => (12, 6),
        _ => (6, 5),
    }
}

/// The first free place from the top, left to right.
fn free_place(placed: &[Box4], w: i64, h: i64) -> Box4 {
    (0..).flat_map(|y| (0..=12 - w).map(move |x| (x, y, w, h)))
        .find(|spot| !placed.iter().any(|other| overlaps(*spot, *other))).expect("there is always room below")
}

fn reads_only(sql: &str) -> bool {
    let mut rest = sql.trim_start();
    loop {
        if let Some(comment) = rest.strip_prefix("--") { rest = comment.split_once('\n').map(|(_, next)| next).unwrap_or("").trim_start(); }
        else if let Some(comment) = rest.strip_prefix("/*") { rest = comment.split_once("*/").map(|(_, next)| next).unwrap_or("").trim_start(); }
        else { break; }
    }
    let word: String = rest.trim_start_matches('(').trim_start().chars().take_while(char::is_ascii_alphabetic).collect();
    ["SELECT", "WITH"].contains(&word.to_uppercase().as_str())
}

fn is_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 10 && bytes.iter().enumerate().all(|(i, b)| if i == 4 || i == 7 { *b == b'-' } else { b.is_ascii_digit() })
}

fn check_filters(filters: &Value, presets: &Value, problems: &mut Vec<String>) {
    let Some(items) = filters.as_array() else { problems.push("config.filters must be a list.".into()); return };
    for (index, filter) in items.iter().enumerate() {
        let name = format!("config.filters[{index}]");
        let kind = filter.get("type").and_then(Value::as_str).unwrap_or("");
        if !FILTER_TYPES.contains(&kind) { problems.push(format!("{name}.type must be one of {}.", FILTER_TYPES.join(", "))); }
        if optional_str(filter, "column").is_none() { problems.push(format!("{name}.column is missing: the SQL column it filters.")); }
        let default = optional_str(filter, "defaultValue").unwrap_or("");
        if kind == "date_range" && !default.is_empty() {
            let valid = match default.strip_prefix('@') {
                Some(preset) => presets.as_array().is_some_and(|known| known.contains(&json!(preset))),
                None => { let sides: Vec<&str> = default.split("..").map(str::trim).collect(); sides.len() <= 2 && sides.iter().all(|side| side.is_empty() || is_date(side)) }
            };
            if !valid { problems.push(format!("{name}.defaultValue must be a period such as @this_month, or YYYY-MM-DD..YYYY-MM-DD.")); }
        }
    }
}

fn new_tabs(titles: &[Value]) -> Vec<Value> {
    titles.iter().filter_map(Value::as_str).map(str::trim).filter(|title| !title.is_empty())
        .map(|title| json!({ "id": uid("tab"), "title": title })).collect()
}

/// The id of a tab given by its id or title; "*" is every tab.
pub fn tab_id(tabs: &[Value], wanted: &str) -> Option<String> {
    if wanted == "*" { return Some("*".to_string()); }
    tabs.iter().find(|tab| tab["id"] == json!(wanted) || tab["title"].as_str().is_some_and(|title| title.to_lowercase() == wanted.to_lowercase()))
        .and_then(|tab| tab["id"].as_str()).map(str::to_string)
}

pub fn dashboard_tabs(dashboard: &Value) -> &[Value] {
    dashboard.get("tabs").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

/// Accepts tab titles and metric names, and turns them into the ids that are stored.
fn resolve_links(config: &mut Map<String, Value>, state: &Value, tabs: &[Value], problems: &mut Vec<String>) {
    if let Some(wanted) = config.get("metric").and_then(Value::as_str).map(str::to_string) {
        match metric_id(state, &wanted) {
            Some(id) => { config.insert("metric".into(), json!(id)); }
            None => problems.push(format!("There is no metric named {wanted}. See bitools_list_metrics.")),
        }
    }
    let Some(drill) = config.get("drill").cloned() else { return };
    let mut link = Map::new();
    let target = optional_str(&drill, "dashboardId");
    let other = target.and_then(|id| dashboards(state).iter().find(|item| item["id"] == json!(id)));
    if let Some(id) = target {
        if other.is_none() { problems.push(format!("config.drill: there is no dashboard {id}.")); }
        link.insert("dashboardId".into(), json!(id));
    }
    match optional_str(&drill, "tab").or(optional_str(&drill, "tabId")) {
        Some(tab) => match if target.is_some() { other.and_then(|item| tab_id(dashboard_tabs(item), tab)) } else { tab_id(tabs, tab) } {
            Some(id) if id != "*" => { link.insert("tabId".into(), json!(id)); }
            _ => problems.push(format!("config.drill: there is no tab {tab}.")),
        },
        None if target.is_none() => problems.push("config.drill needs a dashboardId, a tab, or both.".into()),
        None => {}
    }
    config.insert("drill".into(), Value::Object(link));
}

/// The same for the config that a tool gives a panel of an existing dashboard.
pub fn linked_config(state: &Value, dashboard_id: &str, config: &Map<String, Value>) -> Result<Map<String, Value>, String> {
    let tabs = dashboards(state).iter().find(|item| item["id"] == json!(dashboard_id)).map(dashboard_tabs).unwrap_or(&[]);
    let (mut config, mut problems) = (config.clone(), Vec::new());
    // null switches a link off.
    if config.get("drill").is_some_and(Value::is_null) { return Ok(config); }
    resolve_links(&mut config, state, tabs, &mut problems);
    if problems.is_empty() { Ok(config) } else { Err(problems.join(" ")) }
}

/// The dashboard to save, or everything that is wrong with it.
fn plan(state: &Value, args: &Value) -> Result<Value, Vec<String>> {
    let mut errors = Vec::new();
    let title = required_str(args, "title").unwrap_or_else(|error| { errors.push(error); "" });
    if title.chars().count() > 200 { errors.push("title is too long (max 200 characters).".into()); }
    let folder = optional_str(args, "folderId").unwrap_or("");
    if !folder.is_empty() && !folders(state).iter().any(|item| item["id"] == json!(folder)) {
        errors.push(format!("Folder not found: {folder}. See bitools_list_folders."));
    }
    let interval = args.get("refreshIntervalMs").filter(|value| !value.is_null());
    if interval.is_some_and(|value| !value.as_i64().is_some_and(|ms| REFRESH_INTERVALS.contains(&ms))) {
        errors.push(format!("refreshIntervalMs must be one of {REFRESH_INTERVALS:?}."));
    }
    let titles = args.get("tabs").and_then(Value::as_array).cloned().unwrap_or_default();
    let tabs = new_tabs(&titles);
    if tabs.len() != titles.len() || titles.len() > 20 || titles.len() == 1 { errors.push("tabs must be 2 to 20 titles, or left out.".into()); }
    if (1..tabs.len()).any(|index| tab_id(&tabs[..index], tabs[index]["title"].as_str().unwrap_or("")).is_some()) {
        errors.push("Every tab needs a title of its own.".into());
    }

    let items = args.get("panels").and_then(Value::as_array).cloned().unwrap_or_default();
    if items.is_empty() || items.len() > MAX_PANELS { errors.push(format!("panels must hold 1 to {MAX_PANELS} panels.")); }
    let catalog = chart_catalog();
    let shared = optional_str(args, "targetConnection");
    let mut placed: Vec<(String, Box4, String)> = Vec::new();
    let mut panels: Vec<Value> = Vec::new();
    for (index, item) in items.iter().enumerate() {
        let chart_type = optional_str(item, "chartType").unwrap_or("");
        let panel_title = optional_str(item, "title").unwrap_or("");
        let label = format!("panels[{index}] {panel_title}").trim_end().to_string();
        let mut problems = Vec::new();
        if !CHART_TYPES.contains(&chart_type) {
            errors.push(format!("{label}: chartType must be one of {}.", CHART_TYPES.join(", ")));
            continue;
        }

        let mut target = String::new();
        let sql = optional_str(item, "sql");
        if chart_type != "text" {
            let mut binding = item.clone();
            if optional_str(item, "targetConnection").is_none() { binding["targetConnection"] = json!(shared); }
            match bi_connection(state, &binding) {
                Ok(Some(name)) => target = name,
                Ok(None) => problems.push("targetConnection is missing, on the panel or for the whole dashboard. See bitools_get_settings.".into()),
                Err(error) => problems.push(error),
            }
            match sql {
                Some(sql) if !reads_only(sql) => problems.push("sql must be a read-only query that starts with SELECT or WITH.".into()),
                // A filter with fixed options, a date or a text needs no query of its own.
                None if chart_type != "filter" => problems.push("sql is missing.".into()),
                _ => {}
            }
        }

        let mut config = starting_config(chart_type, item.get("config").and_then(Value::as_object));
        if let Some(given) = item.get("config").filter(|value| !value.is_null()) {
            let known = |key: &str| [&catalog["commonConfig"], &catalog["chartConfig"][chart_type]].iter()
                .any(|keys| keys.as_array().is_some_and(|keys| keys.contains(&json!(key))));
            match given.as_object() {
                Some(given) => for (key, value) in given {
                    if !known(key) { problems.push(format!("config.{key} does not exist for {chart_type}. See bitools://chart-config.")); }
                    let index_key = key.ends_with("Column") || ["column", "pivotRowCol", "pivotColCol", "pivotValueCol"].contains(&key.as_str());
                    if index_key && value.as_i64().is_none_or(|number| number < -1) {
                        problems.push(format!("config.{key} must be a zero-based column number, not a name."));
                    }
                    config.insert(key.clone(), value.clone());
                },
                None => problems.push("config must be an object.".into()),
            }
        }
        if chart_type == "text" { problems.extend(check_text(&config)); }
        if let Some(filters) = config.get("filters") { check_filters(filters, &catalog["datePresets"], &mut problems); }
        if chart_type == "filter" && config.get("filters").and_then(Value::as_array).is_none_or(Vec::is_empty) {
            problems.push("a filter panel needs config.filters.".into());
        }
        if config.get("maxRows").is_some_and(|rows| !rows.as_i64().is_some_and(|rows| (1..=5000).contains(&rows))) {
            problems.push("config.maxRows must be 1 to 5000.".into());
        }
        resolve_links(&mut config, state, &tabs, &mut problems);

        let tab = match optional_str(item, "tab") {
            Some(wanted) => tab_id(&tabs, wanted).unwrap_or_else(|| { problems.push(format!("there is no tab {wanted}.")); String::new() }),
            None => tabs.first().and_then(|tab| tab["id"].as_str()).unwrap_or("").to_string(),
        };
        let neighbours: Vec<(Box4, &str)> = placed.iter()
            .filter(|(other, _, _)| *other == tab || other == "*" || tab == "*").map(|(_, spot, name)| (*spot, name.as_str())).collect();
        let number = |key: &str| item.get(key).filter(|value| !value.is_null()).map(|value| value.as_i64().unwrap_or(i64::MIN));
        let (width, height) = default_size(chart_type);
        let (w, h) = (number("w").unwrap_or(width), number("h").unwrap_or(height));
        if !(1..=12).contains(&w) || !(1..=12).contains(&h) {
            problems.push("w and h must be whole numbers from 1 to 12.".into());
        } else {
            let spot = match (number("x"), number("y")) {
                // Filters show in the bar above the grid; their place only sets the order there.
                (None, None) if chart_type == "filter" => {
                    let before = panels.iter().filter(|panel| panel["chartType"] == json!("filter")).count() as i64;
                    ((before % 3) * 4, before / 3 * 2, w, h)
                }
                (None, None) => free_place(&neighbours.iter().map(|(spot, _)| *spot).collect::<Vec<_>>(), w, h),
                (x, y) => (x.unwrap_or(0), y.unwrap_or(i64::MIN), w, h),
            };
            if spot.0 < 0 || spot.0 + w > 12 || !(0..=200).contains(&spot.1) {
                problems.push("give both x and y with x + w at most 12 and y from 0 to 200, or leave both out to have it placed.".into());
            } else {
                if chart_type != "filter" {
                    if let Some((_, other)) = neighbours.iter().find(|(other, _)| overlaps(spot, *other)) { problems.push(format!("overlaps {other}.")); }
                    placed.push((tab.clone(), spot, label.clone()));
                }
                let mut panel = new_panel(chart_type, panel_title, sql, index, &target, Value::Object(config));
                for (key, value) in [("x", spot.0), ("y", spot.1), ("w", w), ("h", h)] { panel[key] = json!(value); }
                if !tab.is_empty() { panel["tabId"] = json!(tab); }
                panels.push(panel);
            }
        }
        errors.extend(problems.into_iter().map(|problem| format!("{label}: {problem}")));
    }
    if !errors.is_empty() { return Err(errors); }

    let order = dashboards(state).iter().filter_map(|item| item["order"].as_f64()).fold(0.0, f64::max) as i64 + 1;
    let mut dashboard = json!({ "id": uid("dashboard"), "title": title, "folderId": folder, "order": order, "panels": panels });
    if !tabs.is_empty() { dashboard["tabs"] = json!(tabs); }
    if let Some(ms) = interval { dashboard["refreshIntervalMs"] = ms.clone(); }
    Ok(dashboard)
}

fn report(errors: Vec<String>) -> String {
    format!("Nothing was saved. Fix these {} problems and call it again:\n- {}", errors.len(), errors.join("\n- "))
}

pub fn build_dashboard(args: &Value) -> Value {
    if args.get("validateOnly").and_then(Value::as_bool) == Some(true) {
        let state = read_raw();
        return match plan(state.get("dashboard").unwrap_or(&state), args) {
            Ok(dashboard) => tool_value(&json!({ "valid": true, "panels": dashboard["panels"].as_array().map(Vec::len) })),
            Err(errors) => tool_text(&report(errors), true),
        };
    }
    match mutate_state(|state| {
        let dashboard = plan(state, args).map_err(report)?;
        dashboards_mut(state).push(dashboard.clone());
        Ok(dashboard)
    }) {
        Ok(dashboard) => tool_value(&json!({
            "dashboardId": dashboard["id"],
            "title": dashboard["title"],
            "tabs": dashboard_tabs(&dashboard),
            "panels": dashboard["panels"].as_array().into_iter().flatten().map(|panel| json!({
                "id": panel["id"], "title": panel["title"], "chartType": panel["chartType"],
                "x": panel["x"], "y": panel["y"], "w": panel["w"], "h": panel["h"]
            })).collect::<Vec<_>>(),
            "next": "The SQL has not been run by this tool. When BITools is open, wait a few seconds and call bitools_get_panel_status to see errors and empty panels."
        })),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> Value {
        json!({ "folders": [], "biConnections": [{ "name": "Gold" }], "metrics": [{ "id": "m1", "name": "Net sales" }],
            "dashboards": [{ "id": "old", "order": 4, "panels": [], "tabs": [{ "id": "t9", "title": "Detail" }] }] })
    }

    #[test]
    fn a_valid_dashboard_gets_places_ids_and_links() {
        let result = plan(&state(), &json!({
            "title": "Sales", "targetConnection": "gold", "tabs": ["Summary", "Detail"],
            "panels": [
                { "chartType": "filter", "tab": "*", "config": { "filters": [{ "key": "d", "column": "date", "type": "date_range", "defaultValue": "@this_month" }] } },
                { "chartType": "kpi", "title": "Net", "sql": "-- net\nSELECT 1", "config": { "metric": "net sales", "drill": { "tab": "detail" } } },
                { "chartType": "kpi", "title": "Two", "sql": "WITH a AS (SELECT 1) SELECT * FROM a", "config": { "drill": { "dashboardId": "old", "tab": "Detail" } } },
                { "chartType": "table", "title": "Rows", "tab": "Detail", "sql": "SELECT 1" }
            ]
        })).unwrap();
        let panels = result["panels"].as_array().unwrap();
        assert_eq!(result["order"], json!(5));
        assert_eq!(panels[0]["tabId"], json!("*"));
        assert_eq!((&panels[1]["x"], &panels[1]["y"]), (&json!(0), &json!(0)));
        assert_eq!((&panels[2]["x"], &panels[2]["y"]), (&json!(3), &json!(0)));
        assert_eq!((&panels[3]["x"], &panels[3]["y"]), (&json!(0), &json!(0)));
        assert_eq!(panels[1]["targetConnection"], json!("Gold"));
        assert_eq!(panels[1]["config"]["metric"], json!("m1"));
        assert_eq!(panels[1]["config"]["agg"], json!("sum"));
        assert_eq!(panels[1]["config"]["drill"], json!({ "tabId": result["tabs"][1]["id"] }));
        assert_eq!(panels[2]["config"]["drill"], json!({ "dashboardId": "old", "tabId": "t9" }));
    }

    #[test]
    fn every_problem_is_reported_at_once() {
        let errors = plan(&state(), &json!({
            "title": "Sales", "folderId": "nope", "refreshIntervalMs": 7, "tabs": ["A", "a"],
            "panels": [
                { "chartType": "bars" },
                { "chartType": "bar", "title": "No connection", "sql": "DELETE FROM x", "x": 0, "y": 0, "w": 6, "h": 4 },
                { "chartType": "bar", "title": "Over", "targetConnection": "Gold", "sql": "SELECT 1", "x": 5, "y": 1, "w": 6, "h": 4, "config": { "xColumn": "month", "colour": "red", "maxRows": 9000, "metric": "GMV", "drill": {} } },
                { "chartType": "filter", "targetConnection": "Gold", "tab": "C", "x": 11, "y": 40, "w": 4, "h": 2, "config": { "filters": [{ "type": "date", "defaultValue": "x" }, { "column": "d", "type": "date_range", "defaultValue": "@someday" }] } },
                { "chartType": "text", "x": 1, "w": 2, "h": 2 }
            ]
        })).unwrap_err().join("\n");
        for part in ["Folder not found", "refreshIntervalMs", "title of its own", "panels[0]: chartType", "targetConnection is missing", "read-only", "overlaps panels[1] No connection",
            "config.xColumn must be", "config.colour does not exist", "config.maxRows", "no metric named GMV", "config.drill needs", "no tab C", "x + w at most 12", "filters[0].type",
            "filters[0].column", "filters[1].defaultValue", "panels[4]: give both x and y"] {
            assert!(errors.contains(part), "{part}\n{errors}");
        }
        assert!(plan(&state(), &json!({ "title": "Empty" })).is_err());
    }

    #[test]
    fn links_of_an_existing_dashboard_go_by_name() {
        let link = |config: Value| linked_config(&state(), "old", config.as_object().unwrap()).map(Value::Object);
        assert_eq!(link(json!({ "drill": { "tab": "Detail" }, "metric": "Net sales" })), Ok(json!({ "drill": { "tabId": "t9" }, "metric": "m1" })));
        assert_eq!(link(json!({ "drill": null })), Ok(json!({ "drill": null })));
        assert!(link(json!({ "drill": { "tab": "Gone" } })).is_err());
    }

    #[test]
    fn presets_and_dates_are_valid_defaults() {
        let presets = chart_catalog()["datePresets"].clone();
        for (value, valid) in [("@last_month", true), ("2025-01-01..2025-01-31", true), ("..2025-01-31", true), ("last_month", false), ("@nope", false)] {
            let mut problems = Vec::new();
            check_filters(&json!([{ "column": "d", "type": "date_range", "defaultValue": value }]), &presets, &mut problems);
            assert_eq!(problems.is_empty(), valid, "{value}");
        }
    }
}
