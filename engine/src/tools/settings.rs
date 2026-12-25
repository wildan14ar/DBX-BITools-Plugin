use serde_json::{json, Value};

use crate::core::storage::{dashboards_mut, find_dashboard_mut, folders, mutate_state, read_raw};
use crate::core::util::{arg_i64, optional_str, required_str, tool_text, tool_value};
use crate::tools::check::check_filter_value;

/// The choices in the workbench refresh menu.
pub const REFRESH_INTERVALS: [i64; 8] = [0, 5_000, 10_000, 30_000, 60_000, 300_000, 900_000, 3_600_000];

pub fn get_settings() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    tool_value(&json!({
        "filterValues": state.get("filterValues").cloned().unwrap_or_else(|| json!({})),
        "refreshIntervalMs": state.get("refreshIntervalMs").cloned().unwrap_or_else(|| json!(30000)),
        "collapsedFolderIds": state.get("collapsedFolderIds").cloned().unwrap_or_else(|| json!([])),
        "biConnections": state.get("biConnections").cloned().unwrap_or_else(|| json!([]))
    }))
}

/// Move legacy flat filter values into the active dashboard bucket.
fn nested_filters(state: &mut Value) -> String {
    let active = state.get("activeDashboardId").and_then(Value::as_str).unwrap_or("").to_string();
    let existing = state["filterValues"].take();
    let mut nested = json!({});
    if let Some(object) = existing.as_object() {
        if object.values().any(|value| value.is_string()) {
            let mut bucket = json!({});
            for (key, value) in object {
                if let Some(text) = value.as_str() { bucket[key.clone()] = json!(text); }
            }
            if !active.is_empty() { nested[active.as_str()] = bucket; }
        } else {
            nested = existing;
        }
    }
    state["filterValues"] = nested;
    active
}

fn target_dashboard(args: &Value, state: &mut Value) -> Result<String, String> {
    let requested = optional_str(args, "dashboardId").unwrap_or("").to_string();
    let active = nested_filters(state);
    let target = if requested.is_empty() { active } else { requested };
    if target.is_empty() {
        return Err("Set an active dashboard or pass dashboardId.".to_string());
    }
    if find_dashboard_mut(state, &target).is_none() { return Err(format!("Dashboard not found: {target}")); }
    Ok(target)
}

pub fn set_filter_value(args: &Value) -> Value {
    let key = match required_str(args, "key") {
        Ok(value) if value.len() <= 100 => value.to_string(),
        Ok(_) => return tool_text("Key is too long.", true),
        Err(e) => return tool_text(&e, true),
    };
    // An empty text clears the filter.
    let value = match args.get("value").and_then(Value::as_str) {
        Some(value) if value.len() <= 500 => value.trim().to_string(),
        Some(_) => return tool_text("Value is too long.", true),
        None => return tool_text("Missing argument: value", true),
    };
    match mutate_state(|state| {
        let dashboard = target_dashboard(args, state)?;
        check_filter_value(find_dashboard_mut(state, &dashboard).expect("dashboard found"), &key, &value)?;
        if !state["filterValues"].get(dashboard.as_str()).and_then(Value::as_object).is_some() {
            state["filterValues"][dashboard.as_str()] = json!({});
        }
        state["filterValues"][dashboard.as_str()][key.as_str()] = json!(value);
        Ok(json!({ "dashboardId": dashboard, "key": key, "value": value }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn set_filter_values(args: &Value) -> Value {
    let Some(values) = args.get("values").and_then(Value::as_object) else {
        return tool_text("Missing or invalid argument: values", true);
    };
    if values.len() > 100 {
        return tool_text("Too many filter values (max 100).", true);
    }
    for (key, value) in values {
        if key.len() > 100 || value.as_str().map(str::len).unwrap_or(0) > 500 || !value.is_string() {
            return tool_text("Filter keys must be <=100 chars and values <=500 chars.", true);
        }
    }
    match mutate_state(|state| {
        let dashboard = target_dashboard(args, state)?;
        let target = find_dashboard_mut(state, &dashboard).expect("dashboard found");
        let problems: Vec<String> = values.iter().filter_map(|(key, value)| check_filter_value(target, key, value.as_str().unwrap_or("")).err()).collect();
        if !problems.is_empty() { return Err(format!("Nothing was saved. {}", problems.join(" "))); }
        if !state["filterValues"].get(dashboard.as_str()).and_then(Value::as_object).is_some() {
            state["filterValues"][dashboard.as_str()] = json!({});
        }
        let bucket = state["filterValues"][dashboard.as_str()].as_object_mut().expect("filter bucket");
        for (key, value) in values { bucket.insert(key.clone(), value.clone()); }
        Ok(json!({ "dashboardId": dashboard, "count": bucket.len() }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn clear_filters(args: &Value) -> Value {
    match mutate_state(|state| {
        let dashboard = target_dashboard(args, state)?;
        state["filterValues"][dashboard.as_str()] = json!({});
        Ok(json!({ "dashboardId": dashboard, "cleared": true }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

/// Without an interval of its own, a dashboard follows the general one.
fn follow_general(state: &mut Value, id: Option<&str>) -> usize {
    dashboards_mut(state).iter_mut().filter(|dashboard| id.is_none_or(|id| dashboard["id"] == json!(id)))
        .filter_map(|dashboard| dashboard.as_object_mut().and_then(|dashboard| dashboard.remove("refreshIntervalMs"))).count()
}

pub fn set_refresh_interval(args: &Value) -> Value {
    if args.get("useGeneral").and_then(Value::as_bool) == Some(true) {
        if args.get("intervalMs").is_some_and(|value| !value.is_null()) { return tool_text("Pass intervalMs or useGeneral, not both.", true); }
        return match mutate_state(|state| {
            let id = optional_str(args, "dashboardId");
            if let Some(id) = id { if find_dashboard_mut(state, id).is_none() { return Err(format!("Dashboard not found: {id}")); } }
            let changed = follow_general(state, id);
            Ok(json!({ "changedDashboards": changed, "refreshIntervalMs": state["refreshIntervalMs"] }))
        }) {
            Ok(value) => tool_value(&value),
            Err(error) => tool_text(&error, true),
        };
    }
    let interval = match arg_i64(args, "intervalMs", 0, 3_600_000) {
        Ok(value) => value,
        Err(e) => return tool_text(&e, true),
    };
    if !REFRESH_INTERVALS.contains(&interval) {
        return tool_text(&format!("intervalMs must be one of {REFRESH_INTERVALS:?}; 0 turns auto-refresh off."), true);
    }
    let dashboard_id = optional_str(args, "dashboardId").map(str::to_string);
    match mutate_state(|state| {
        if let Some(id) = &dashboard_id {
            let Some(dashboard) = find_dashboard_mut(state, id) else { return Err(format!("Dashboard not found: {id}")) };
            dashboard["refreshIntervalMs"] = json!(interval);
        } else {
            state["refreshIntervalMs"] = json!(interval);
        }
        Ok(json!({ "dashboardId": dashboard_id, "refreshIntervalMs": interval }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dashboards_can_follow_the_general_interval_again() {
        let mut state = json!({ "dashboards": [{ "id": "a", "refreshIntervalMs": 0 }, { "id": "b", "refreshIntervalMs": 5000 }, { "id": "c" }] });
        assert_eq!(follow_general(&mut state, Some("a")), 1);
        assert_eq!(state["dashboards"], json!([{ "id": "a" }, { "id": "b", "refreshIntervalMs": 5000 }, { "id": "c" }]));
        assert_eq!(follow_general(&mut state, None), 1);
    }

    #[test]
    fn legacy_filter_values_move_into_the_active_dashboard() {
        let mut state = json!({ "activeDashboardId": "d1", "filterValues": { "status": "paid" } });
        assert_eq!(nested_filters(&mut state), "d1");
        assert_eq!(state["filterValues"]["d1"]["status"], json!("paid"));
    }
}

pub fn set_folder_collapsed(args: &Value) -> Value {
    let id = match required_str(args, "folderId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let collapsed = match args.get("collapsed").and_then(Value::as_bool) {
        Some(value) => value,
        None => return tool_text("Missing or invalid argument: collapsed", true),
    };
    match mutate_state(|state| {
        if !folders(state).iter().any(|folder| folder["id"] == json!(id)) { return Err(format!("Folder not found: {id}")); }
        let mut ids: Vec<String> = state
            .get("collapsedFolderIds")
            .and_then(Value::as_array)
            .map(|items| items.iter().filter_map(|item| item.as_str().map(str::to_string)).collect())
            .unwrap_or_default();
        ids.retain(|item| item != &id);
        if collapsed { ids.push(id.clone()); }
        state["collapsedFolderIds"] = json!(ids);
        Ok(json!({ "folderId": id, "collapsed": collapsed }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}
