use serde_json::{json, Value};

use crate::core::storage::{dashboards_mut, mutate_state, uid};
use crate::core::util::{optional_str, required_str, tool_text, tool_value};

fn is_named(value: &Value, key: &str, name: &str) -> bool {
    value.get(key).and_then(Value::as_str).is_some_and(|text| text.trim().to_lowercase() == name.to_lowercase())
}

/// Create a BITools connection, or change the one with that name. The sidecar
/// cannot see DBX connections, so it stores the name and the workbench links it.
fn save(state: &mut Value, args: &Value) -> Result<Value, String> {
    let name = required_str(args, "name")?;
    let new_name = optional_str(args, "newName").unwrap_or(name);
    if name.chars().count() > 100 || new_name.chars().count() > 100 {
        return Err("Connection name is too long (max 100 characters).".to_string());
    }
    let link = optional_str(args, "dbxConnection");
    let database = args.get("database").and_then(Value::as_str).map(str::trim);
    if !state.get("biConnections").is_some_and(Value::is_array) {
        state["biConnections"] = json!([]);
    }
    let items = state["biConnections"].as_array().expect("connections array ensured");
    let found = items.iter().position(|item| is_named(item, "name", name));
    let taken = items.iter().position(|item| is_named(item, "name", new_name));
    let count = items.len();
    if taken.is_some() && taken != found {
        return Err(format!("A BITools connection named {new_name} already exists."));
    }
    // Panels already using a new name mean a DBX connection; do not capture them.
    if taken.is_none()
        && dashboards_mut(state).iter().any(|dashboard| {
            dashboard.get("panels").and_then(Value::as_array)
                .is_some_and(|panels| panels.iter().any(|panel| is_named(panel, "targetConnection", new_name)))
        })
    {
        return Err(format!("Panels already use a DBX connection named {new_name}. Choose another name."));
    }
    let index = match found {
        Some(index) => index,
        None if optional_str(args, "newName").is_some() => return Err(format!("BITools connection not found: {name}")),
        None if link.is_none() => return Err("Missing or empty argument: dbxConnection".to_string()),
        None if count >= 100 => return Err("Too many BITools connections (max 100).".to_string()),
        None => {
            let item = json!({ "id": uid("conn"), "name": name, "connectionId": "", "database": "" });
            state["biConnections"].as_array_mut().expect("connections array ensured").push(item);
            count
        }
    };
    if new_name != name {
        for dashboard in dashboards_mut(state).iter_mut() {
            for panel in dashboard.get_mut("panels").and_then(Value::as_array_mut).into_iter().flatten() {
                if is_named(panel, "targetConnection", name) { panel["targetConnection"] = json!(new_name); }
            }
        }
        state["biConnections"][index]["name"] = json!(new_name);
    }
    let item = &mut state["biConnections"][index];
    if let Some(link) = link {
        item["connectionId"] = json!("");
        item["connectionName"] = json!(link);
    }
    if let Some(database) = database { item["database"] = json!(database); }
    Ok(item.clone())
}

pub fn save_connection(args: &Value) -> Value {
    match mutate_state(|state| save(state, args)) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

/// Removes a connection. Panels that use it have to move to another one first,
/// because the sidecar cannot see which DBX connection they would fall back to.
fn remove(state: &mut Value, args: &Value) -> Result<Value, String> {
    let name = required_str(args, "name")?;
    let items = state.get("biConnections").and_then(Value::as_array).cloned().unwrap_or_default();
    let Some(index) = items.iter().position(|item| is_named(item, "name", name)) else {
        return Err(format!("BITools connection not found: {name}"));
    };
    let next = match optional_str(args, "replaceWith") {
        Some(other) => Some(items.iter().enumerate().find(|(at, item)| *at != index && is_named(item, "name", other))
            .and_then(|(_, item)| item["name"].as_str()).ok_or_else(|| format!("BITools connection to use instead not found: {other}"))?),
        None => None,
    };
    let (mut moved, mut users) = (0, Vec::new());
    for dashboard in dashboards_mut(state).iter_mut() {
        let title = dashboard["title"].as_str().unwrap_or("Untitled").to_string();
        for panel in dashboard.get_mut("panels").and_then(Value::as_array_mut).into_iter().flatten().filter(|panel| is_named(panel, "targetConnection", name)) {
            moved += 1;
            if !users.contains(&title) { users.push(title.clone()); }
            if let Some(next) = next { panel["targetConnection"] = json!(next); }
        }
    }
    if moved > 0 && next.is_none() {
        return Err(format!("{moved} panels use {name}, on: {}. Pass replaceWith with another BITools connection to move them, after the user agreed.", users.join(", ")));
    }
    state["biConnections"].as_array_mut().expect("connections array found").remove(index);
    Ok(json!({ "deleted": name, "movedPanels": moved, "replacedWith": next }))
}

pub fn delete_connection(args: &Value) -> Value {
    match mutate_state(|state| remove(state, args)) {
        Ok(value) => tool_value(&value),
        Err(error) => tool_text(&error, true),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> Value {
        json!({
            "dashboards": [{ "id": "d", "panels": [{ "targetConnection": "sales" }, { "targetConnection": "Main" }] }],
            "biConnections": [{ "id": "b", "name": "Sales", "connectionId": "c1", "database": "gold" }]
        })
    }

    #[test]
    fn creates_a_connection_linked_by_name() {
        let mut state = json!({ "dashboards": [] });
        let made = save(&mut state, &json!({ "name": "HR", "dbxConnection": "Postgres", "database": "hris" })).unwrap();
        assert_eq!([&made["connectionName"], &made["connectionId"], &made["database"]], [&json!("Postgres"), &json!(""), &json!("hris")]);
        assert!(save(&mut state, &json!({ "name": "Other" })).is_err());
        assert_eq!(state["biConnections"].as_array().unwrap().len(), 1);
    }

    #[test]
    fn changes_only_what_is_given_and_renames_panels() {
        let mut state = state();
        save(&mut state, &json!({ "name": "SALES", "database": "silver" })).unwrap();
        assert_eq!(state["biConnections"][0], json!({ "id": "b", "name": "Sales", "connectionId": "c1", "database": "silver" }));
        save(&mut state, &json!({ "name": "Sales", "newName": "Revenue" })).unwrap();
        assert_eq!(state["biConnections"][0]["name"], json!("Revenue"));
        assert_eq!(state["dashboards"][0]["panels"], json!([{ "targetConnection": "Revenue" }, { "targetConnection": "Main" }]));
    }

    #[test]
    fn a_connection_in_use_needs_a_replacement() {
        let mut state = state();
        state["biConnections"].as_array_mut().unwrap().push(json!({ "id": "n", "name": "New" }));
        assert!(remove(&mut state, &json!({ "name": "sales" })).unwrap_err().contains("1 panels"));
        assert!(remove(&mut state, &json!({ "name": "Sales", "replaceWith": "sales" })).is_err());
        assert!(remove(&mut state, &json!({ "name": "Gone" })).is_err());
        assert_eq!(state["biConnections"].as_array().unwrap().len(), 2);
        assert_eq!(remove(&mut state, &json!({ "name": "Sales", "replaceWith": "new" })).unwrap()["movedPanels"], json!(1));
        assert_eq!(state["dashboards"][0]["panels"], json!([{ "targetConnection": "New" }, { "targetConnection": "Main" }]));
        assert_eq!(state["biConnections"], json!([{ "id": "n", "name": "New" }]));
    }

    #[test]
    fn refuses_names_that_mean_something_else() {
        let mut state = state();
        assert!(save(&mut state, &json!({ "name": "main", "dbxConnection": "X" })).is_err());
        assert!(save(&mut state, &json!({ "name": "Sales", "newName": "Main" })).is_err());
        assert!(save(&mut state, &json!({ "name": "Nope", "newName": "New" })).is_err());
        assert_eq!(state["biConnections"].as_array().unwrap().len(), 1);
    }
}
