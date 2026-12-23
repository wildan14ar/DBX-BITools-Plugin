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
    fn refuses_names_that_mean_something_else() {
        let mut state = state();
        assert!(save(&mut state, &json!({ "name": "main", "dbxConnection": "X" })).is_err());
        assert!(save(&mut state, &json!({ "name": "Sales", "newName": "Main" })).is_err());
        assert!(save(&mut state, &json!({ "name": "Nope", "newName": "New" })).is_err());
        assert_eq!(state["biConnections"].as_array().unwrap().len(), 1);
    }
}
