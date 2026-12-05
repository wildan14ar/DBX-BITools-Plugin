use serde_json::{json, Value};

use crate::core::storage::{mutate_state, read_raw};
use crate::core::util::{arg_i64, required_str, tool_text, tool_value};

pub fn get_settings() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    tool_value(&json!({
        "filterValues": state.get("filterValues").cloned().unwrap_or_else(|| json!({})),
        "refreshIntervalMs": state.get("refreshIntervalMs").cloned().unwrap_or_else(|| json!(30000)),
        "collapsedFolderIds": state.get("collapsedFolderIds").cloned().unwrap_or_else(|| json!([]))
    }))
}

pub fn set_filter_value(args: &Value) -> Value {
    let key = match required_str(args, "key") {
        Ok(value) if value.len() <= 100 => value.to_string(),
        Ok(_) => return tool_text("Key is too long.", true),
        Err(e) => return tool_text(&e, true),
    };
    let value = match required_str(args, "value") {
        Ok(value) if value.len() <= 500 => value.to_string(),
        Ok(_) => return tool_text("Value is too long.", true),
        Err(e) => return tool_text(&e, true),
    };
    match mutate_state(|state| {
        if !state.get("filterValues").and_then(Value::as_object).is_some() {
            state["filterValues"] = json!({});
        }
        state["filterValues"][key.clone()] = json!(value);
        Ok(json!({ "key": key, "value": value }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn set_refresh_interval(args: &Value) -> Value {
    let interval = match arg_i64(args, "intervalMs", 5000, 60000) {
        Ok(value) => value,
        Err(e) => return tool_text(&e, true),
    };
    if ![5000, 10000, 30000, 60000].contains(&interval) {
        return tool_text("intervalMs must be 5000, 10000, 30000 or 60000.", true);
    }
    match mutate_state(|state| {
        state["refreshIntervalMs"] = json!(interval);
        Ok(json!({ "refreshIntervalMs": interval }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn set_folder_collapsed(args: &Value) -> Value {
    let id = match required_str(args, "folderId") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    let collapsed = match args.get("collapsed").and_then(Value::as_bool) {
        Some(value) => value,
        None => return tool_text("Missing or invalid argument: collapsed", true),
    };
    match mutate_state(|state| {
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
