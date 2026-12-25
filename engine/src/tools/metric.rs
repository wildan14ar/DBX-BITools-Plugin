use serde_json::{json, Value};

use crate::core::storage::{mutate_state, read_raw, uid};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

const MAX_METRICS: usize = 200;

pub fn metrics(state: &Value) -> &[Value] {
    state.get("metrics").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[])
}

fn named(metric: &Value, name: &str) -> bool {
    metric.get("name").and_then(Value::as_str).is_some_and(|own| own.trim().to_lowercase() == name.trim().to_lowercase())
}

/// The id of a metric given by its id or name.
pub fn metric_id(state: &Value, wanted: &str) -> Option<String> {
    metrics(state).iter().find(|metric| metric["id"] == json!(wanted) || named(metric, wanted))
        .and_then(|metric| metric.get("id").and_then(Value::as_str)).map(str::to_string)
}

pub fn list_metrics() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    tool_value(&json!({
        "metrics": metrics(state),
        "note": "These are the company's own definitions and win over any general one. If a metric you need is missing, state the definition you used and offer to save it."
    }))
}

fn save(state: &mut Value, args: &Value) -> Result<Value, String> {
    let name = required_str(args, "name")?.to_string();
    for (key, max) in [("name", 100), ("newName", 100), ("definition", 1000), ("sql", 4000), ("unit", 40), ("target", 200)] {
        if args.get(key).and_then(Value::as_str).is_some_and(|text| text.chars().count() > max) {
            return Err(format!("{key} is too long (max {max} characters)."));
        }
    }
    let known = metrics(state).iter().position(|metric| named(metric, &name));
    if known.is_none() && optional_str(args, "definition").is_none() {
        return Err(format!("There is no metric named {name} yet; a new one needs a definition."));
    }
    if known.is_none() && metrics(state).len() >= MAX_METRICS { return Err(format!("At most {MAX_METRICS} metrics.")); }
    if let Some(new_name) = optional_str(args, "newName") {
        if metrics(state).iter().enumerate().any(|(index, metric)| Some(index) != known && named(metric, new_name)) {
            return Err(format!("Another metric is already named {new_name}."));
        }
    }
    if !state["metrics"].is_array() { state["metrics"] = json!([]); }
    let items = state["metrics"].as_array_mut().expect("metrics array");
    let index = known.unwrap_or_else(|| {
        items.push(json!({ "id": uid("metric"), "name": name }));
        items.len() - 1
    });
    let metric = &mut items[index];
    if let Some(new_name) = optional_str(args, "newName") { metric["name"] = json!(new_name); }
    for key in ["definition", "sql", "unit", "target"] {
        if let Some(text) = args.get(key).and_then(Value::as_str) {
            if text.trim().is_empty() && key != "definition" { metric.as_object_mut().expect("metric object").remove(key); }
            else if !text.trim().is_empty() { metric[key] = json!(text.trim()); }
        }
    }
    match args.get("lowerIsBetter").and_then(Value::as_bool) {
        Some(true) => metric["lowerIsBetter"] = json!(true),
        Some(false) => { metric.as_object_mut().expect("metric object").remove("lowerIsBetter"); }
        None => {}
    }
    Ok(metric.clone())
}

pub fn save_metric(args: &Value) -> Value {
    match mutate_state(|state| save(state, args)) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

pub fn delete_metric(args: &Value) -> Value {
    let name = match required_str(args, "name") { Ok(value) => value.to_string(), Err(e) => return tool_text(&e, true) };
    match mutate_state(|state| {
        let Some(id) = metric_id(state, &name) else { return Err(format!("Metric not found: {name}")) };
        state["metrics"].as_array_mut().expect("metrics array").retain(|metric| metric["id"] != json!(id));
        Ok(json!({ "deleted": name }))
    }) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_metric_is_created_once_and_then_changed_by_name() {
        let mut state = json!({});
        assert!(save(&mut state, &json!({ "name": "Net sales" })).unwrap_err().contains("needs a definition"));
        let first = save(&mut state, &json!({ "name": "Net sales", "definition": "Without returns", "unit": "IDR" })).unwrap();
        let second = save(&mut state, &json!({ "name": "net SALES", "unit": "", "target": "5 bn", "lowerIsBetter": true })).unwrap();
        assert_eq!(metrics(&state).len(), 1);
        assert_eq!(first["id"], second["id"]);
        assert_eq!(second["definition"], json!("Without returns"));
        assert!(second.get("unit").is_none());
        assert_eq!(metric_id(&state, "NET sales"), first["id"].as_str().map(str::to_string));
        save(&mut state, &json!({ "name": "GMV", "definition": "All orders" })).unwrap();
        assert!(save(&mut state, &json!({ "name": "GMV", "newName": "Net Sales" })).is_err());
    }
}
