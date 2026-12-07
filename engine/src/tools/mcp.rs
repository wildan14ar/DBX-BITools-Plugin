use serde_json::{json, Map, Value};

use crate::core::storage::{dashboards, read_raw};
use crate::core::util::{required_str, tool_text, tool_value};
use crate::tools::panel::CHART_TYPES;

const SETTINGS_URI: &str = "bitools://settings";
const CONFIG_URI: &str = "bitools://chart-config";
const DASHBOARD_PREFIX: &str = "bitools://dashboard/";

pub fn list_resources() -> Value {
    let state = read_raw();
    let state = state.get("dashboard").unwrap_or(&state);
    let mut resources = vec![
        json!({
            "uri": SETTINGS_URI,
            "name": "BITools settings",
            "description": "Filter values, refresh interval and collapsed folders.",
            "mimeType": "application/json"
        }),
        json!({
            "uri": CONFIG_URI,
            "name": "BITools chart config",
            "description": "Chart types and supported configuration keys.",
            "mimeType": "application/json"
        }),
    ];
    for dashboard in dashboards(state) {
        let id = dashboard.get("id").and_then(Value::as_str).unwrap_or("");
        let title = dashboard.get("title").and_then(Value::as_str).unwrap_or("Untitled");
        resources.push(json!({
            "uri": format!("{DASHBOARD_PREFIX}{id}"),
            "name": title,
            "description": "Dashboard definition with panels, SQL and chart config.",
            "mimeType": "application/json"
        }));
    }
    tool_value(&json!({ "resources": resources }))
}

pub fn read_resource(args: &Value) -> Value {
    let uri = match required_str(args, "uri") {
        Ok(value) => value.to_string(),
        Err(error) => return tool_text(&error, true),
    };
    if uri == SETTINGS_URI {
        let state = read_raw();
        let state = state.get("dashboard").unwrap_or(&state);
        return tool_value(&json!({
            "filterValues": state.get("filterValues").cloned().unwrap_or_else(|| json!({})),
            "refreshIntervalMs": state.get("refreshIntervalMs").cloned().unwrap_or_else(|| json!(30000)),
            "collapsedFolderIds": state.get("collapsedFolderIds").cloned().unwrap_or_else(|| json!([]))
        }));
    }
    if uri == CONFIG_URI {
        return tool_value(&json!({
            "chartTypes": CHART_TYPES,
            "commonConfig": [
                "colors", "legend", "showLabels", "axisTitleX", "axisTitleY",
                "sort", "limit", "opacity", "padding", "titlePosition"
            ],
            "filterTypes": ["enum", "multi_enum", "date_range", "number_range", "text_contains"],
            "tableConfig": ["pageSize", "showTotals", "rowHeight", "tableMode", "tableScroll"],
            "filterConfig": ["key", "label", "column", "type", "options", "defaultValue", "searchable", "dependsOn"]
        }));
    }
    if let Some(id) = uri.strip_prefix(DASHBOARD_PREFIX) {
        let state = read_raw();
        let state = state.get("dashboard").unwrap_or(&state);
        if let Some(dashboard) = dashboards(state).iter().find(|item| item.get("id").and_then(Value::as_str) == Some(id)) {
            return tool_value(dashboard);
        }
        return tool_text(&format!("Dashboard not found: {id}"), true);
    }
    tool_text(&format!("Unknown resource URI: {uri}"), true)
}

fn prompt_entry(name: &str, description: &str, arguments: Value) -> Value {
    json!({
        "name": name,
        "description": description,
        "arguments": arguments
    })
}

pub fn list_prompts() -> Value {
    tool_value(&json!({ "prompts": [
        prompt_entry("dashboard-summary", "Summarize a saved dashboard and its panels.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true }
        ])),
        prompt_entry("panel-insight", "Analyze one panel and suggest improvements.", json!([
            { "name": "dashboardId", "description": "Dashboard id", "required": true },
            { "name": "panelId", "description": "Panel id", "required": true }
        ])),
        prompt_entry("build-dashboard", "Plan a new dashboard from a business question.", json!([
            { "name": "goal", "description": "Business question or goal", "required": true }
        ])),
        prompt_entry("filter-guide", "Explain how to configure dashboard filters.", json!([]))
    ] }))
}

fn fill(template: &str, arguments: &Map<String, Value>) -> String {
    let mut result = template.to_string();
    for (key, value) in arguments {
        let text = value.as_str().map(str::to_string).unwrap_or_else(|| value.to_string());
        result = result.replace(&format!("{{{{{key}}}}}"), &text);
    }
    result
}

pub fn get_prompt(args: &Value) -> Value {
    let name = match required_str(args, "name") {
        Ok(value) => value.to_string(),
        Err(error) => return tool_text(&error, true),
    };
    let arguments = args.get("arguments").and_then(Value::as_object).cloned().unwrap_or_default();
    let template = match name.as_str() {
        "dashboard-summary" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            format!(
                "Read the BITools resource bitools://dashboard/{id} and summarize: the dashboard goal, each panel's chart type and SQL, and any suspicious configuration. Suggest concrete improvements."
            )
        }
        "panel-insight" => {
            let id = arguments.get("dashboardId").and_then(Value::as_str).unwrap_or("");
            let panel = arguments.get("panelId").and_then(Value::as_str).unwrap_or("");
            format!(
                "In dashboard {id}, inspect panel {panel}. Explain what its SQL measures, whether the chart config fits the result columns, and propose a better chart type or filter."
            )
        }
        "build-dashboard" => {
            let goal = arguments.get("goal").and_then(Value::as_str).unwrap_or("");
            format!(
                "Design a BITools dashboard for this goal: {goal}. First list the metrics and dimensions, then call bitools_create_dashboard and bitools_add_panel for each panel. Use only read-only SQL and the connections the user has granted."
            )
        }
        "filter-guide" => (
            "Explain BITools filter types (enum, multi_enum, date_range, number_range, text_contains). \
             Show how to set config.filters with key/column/type and how values are injected into panel SQL. \
             Mention defaultValue, searchable and dependsOn."
        ).to_string(),
        _ => return tool_text(&format!("Unknown prompt: {name}"), true),
    };
    tool_value(&json!({
        "description": format!("BITools prompt: {name}"),
        "messages": [{
            "role": "user",
            "content": { "type": "text", "text": fill(&template, &arguments) }
        }]
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn payload(result: &Value) -> Value {
        let text = result.pointer("/content/0/text").and_then(Value::as_str).unwrap();
        serde_json::from_str(text).unwrap()
    }

    #[test]
    fn prompt_renders_arguments() {
        let mut arguments = Map::new();
        arguments.insert("dashboardId".to_string(), json!("d1"));
        let prompt = payload(&get_prompt(&json!({ "name": "dashboard-summary", "arguments": arguments })));
        let text = prompt.pointer("/messages/0/content/text").and_then(Value::as_str).unwrap_or("");
        assert!(text.contains("bitools://dashboard/d1"));
    }

    #[test]
    fn resources_include_static_and_dashboard_entries() {
        let resources = payload(&list_resources());
        let items = resources.pointer("/resources").and_then(Value::as_array).unwrap();
        assert!(items.iter().any(|item| item["uri"] == json!(SETTINGS_URI)));
        assert!(items.iter().any(|item| item["uri"] == json!(CONFIG_URI)));
    }
}
