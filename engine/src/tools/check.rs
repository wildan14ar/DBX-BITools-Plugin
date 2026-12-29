//! What every tool that writes a panel or a filter value checks first, so that a mistake is reported instead of saved.
use std::sync::LazyLock;

use serde_json::{json, Map, Value};

use crate::core::util::optional_str;
use crate::tools::mcp::chart_catalog;

const FILTER_TYPES: [&str; 5] = ["enum", "multi_enum", "date_range", "number_range", "text_contains"];

/// Every config key with its type, allowed values, default and meaning; served as part of bitools://chart-config.
pub static OPTIONS: LazyLock<Value> = LazyLock::new(|| serde_json::from_str(include_str!("../chart-options.json")).expect("valid chart options"));

pub fn knows(chart_type: &str, key: &str) -> bool {
    let catalog = chart_catalog();
    [&catalog["commonConfig"], &catalog["chartConfig"][chart_type]].iter()
        .any(|keys| keys.as_array().is_some_and(|keys| keys.contains(&json!(key))))
}

/// DBX only runs read-only SQL for plugins, so anything else would never work.
pub fn check_sql(sql: &str) -> Result<(), String> {
    let mut rest = sql.trim_start();
    loop {
        if let Some(comment) = rest.strip_prefix("--") { rest = comment.split_once('\n').map(|(_, next)| next).unwrap_or("").trim_start(); }
        else if let Some(comment) = rest.strip_prefix("/*") { rest = comment.split_once("*/").map(|(_, next)| next).unwrap_or("").trim_start(); }
        else { break; }
    }
    let word: String = rest.trim_start_matches('(').trim_start().chars().take_while(char::is_ascii_alphabetic).collect();
    if ["SELECT", "WITH"].contains(&word.to_uppercase().as_str()) { Ok(()) } else { Err("sql must be a read-only query that starts with SELECT or WITH.".to_string()) }
}

fn is_date(text: &str) -> bool {
    let bytes = text.as_bytes();
    bytes.len() == 10 && bytes.iter().enumerate().all(|(i, b)| if i == 4 || i == 7 { *b == b'-' } else { b.is_ascii_digit() })
}

fn is_preset(text: &str) -> bool {
    text.strip_prefix('@').is_some_and(|name| chart_catalog()["datePresets"].as_array().is_some_and(|known| known.contains(&json!(name))))
}

fn is_text(value: &Value) -> bool { value.as_str().is_some_and(|text| !text.trim().is_empty()) }
fn is_column(value: &Value) -> bool { value.as_i64().is_some_and(|number| number >= 0) }

fn is_format(value: &Value) -> bool {
    value.as_object().is_some_and(|format| format.iter().all(|(key, value)| match key.as_str() {
        "style" => ["number", "currency", "percent", "ratio"].iter().any(|style| value == style),
        "currency" => value.as_str().is_some_and(|code| code.len() == 3 && code.bytes().all(|byte| byte.is_ascii_alphabetic())),
        "locale" => is_text(value),
        "decimals" => value.as_i64().is_some_and(|number| (0..=10).contains(&number)),
        "compact" => value.is_boolean(),
        _ => false,
    }))
}

fn is_color_rule(rule: &Value) -> bool {
    is_column(&rule["column"])
        && ["<", "<=", ">", ">=", "=", "!="].iter().any(|op| rule["op"] == *op)
        && ["good", "warning", "critical"].iter().any(|color| rule["color"] == *color)
        && (is_column(&rule["compareColumn"]) || rule["value"].is_number() || rule["value"].is_string())
}

/// One series of a mixed chart; without an axis it uses the primary one.
fn is_series(series: &Value) -> bool {
    is_column(&series["column"])
        && ["bar", "line", "area"].iter().any(|kind| series["type"] == *kind)
        && (series["axis"].is_null() || ["primary", "secondary"].iter().any(|axis| series["axis"] == *axis))
}

/// What a value of this option must be, when it is not.
fn fault(value: &Value, option: &Value) -> Option<String> {
    let all = |test: fn(&Value) -> bool| value.as_array().is_some_and(|items| items.iter().all(test));
    let (valid, wanted) = match option["type"].as_str().unwrap_or("") {
        "column" => (value.as_i64().is_some_and(|number| number >= -1), "a zero-based column number, not a name".to_string()),
        "columns" => (all(is_column), "a list of zero-based column numbers, not names".to_string()),
        "periods" => (value.as_array().is_some_and(|items| items.len() <= 6) && all(|item| item.as_u64().is_some_and(|period| period >= 2)), "a list of up to 6 whole numbers from 2, such as [5, 10, 20]".to_string()),
        "boolean" => (value.is_boolean(), "true or false".to_string()),
        "choice" => {
            let known = option["values"].as_array().map(Vec::as_slice).unwrap_or(&[]);
            (known.contains(value), format!("one of {}", known.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(", ")))
        }
        kind @ ("number" | "integer") => {
            let (min, max) = (option["min"].as_f64(), option["max"].as_f64());
            let whole = kind == "integer";
            let fits = value.as_f64().is_some_and(|number| (!whole || number.fract() == 0.0) && min.is_none_or(|min| number >= min) && max.is_none_or(|max| number <= max));
            let kind = if whole { "a whole number" } else { "a number" };
            (fits, match (min, max) { (Some(min), Some(max)) => format!("{kind} from {min} to {max}"), _ => kind.to_string() })
        }
        "text" => (value.is_string(), "a text".to_string()),
        "color" => (is_text(value), "a color such as #2b6ef2".to_string()),
        "colors" => (all(is_text), "a list of colors such as #2b6ef2".to_string()),
        "range" => (value.as_array().is_some_and(|items| items.len() == 2 && items.iter().all(Value::is_number)), "[smallest, largest]".to_string()),
        "thresholds" => (all(|item| item["value"].is_number() && is_text(&item["color"])), "a list of { value: 0 to 1, color }".to_string()),
        "format" => (is_format(value), "{ style: number|currency|percent|ratio, currency: 'IDR', decimals, compact, locale }".to_string()),
        "columnFormats" => (value.as_object().is_some_and(|formats| formats.iter().all(|(column, format)| column.parse::<u32>().is_ok() && is_format(format))),
            "{ '<column number>': format }, with format as in numberNote".to_string()),
        "colorRules" => (all(is_color_rule), "a list of { column, op: <|<=|>|>=|=|!=, value or compareColumn, color: good|warning|critical }, with column numbers".to_string()),
        "series" => (value.as_array().is_some_and(|items| !items.is_empty() && items.iter().all(is_series)),
            "a list of { column: number, type: bar|line|area, axis: primary|secondary }; see mixedNote".to_string()),
        "drill" => (value.is_object(), "an object; see drillNote".to_string()),
        _ => (true, String::new()),
    };
    (!valid).then_some(wanted)
}

pub fn check_filters(filters: &Value, problems: &mut Vec<String>) {
    let Some(items) = filters.as_array() else { problems.push("config.filters must be a list.".into()); return };
    for (index, filter) in items.iter().enumerate() {
        let name = format!("config.filters[{index}]");
        let kind = filter.get("type").and_then(Value::as_str).unwrap_or("");
        if !FILTER_TYPES.contains(&kind) { problems.push(format!("{name}.type must be one of {}.", FILTER_TYPES.join(", "))); }
        if optional_str(filter, "column").is_none() { problems.push(format!("{name}.column is missing: the SQL column it filters.")); }
        for (key, value) in filter.as_object().into_iter().flatten().filter(|(_, value)| !value.is_null()) {
            let wanted = match key.as_str() {
                "required" | "searchable" => (!value.is_boolean()).then_some("true or false"),
                "options" => (!value.as_array().is_some_and(|items| items.iter().all(Value::is_string))).then_some("a list of texts"),
                "labelColumn" => (!value.is_string()).then_some("the name of a column in the filter's query"),
                "key" | "label" | "dependsOn" | "defaultValue" => (!value.is_string()).then_some("a text"),
                "column" | "type" => None,
                _ => Some("left out: it does not exist"),
            };
            if let Some(wanted) = wanted { problems.push(format!("{name}.{key} must be {wanted}.")); }
        }
        let default = optional_str(filter, "defaultValue").unwrap_or("");
        if kind == "date_range" && !default.is_empty() && !is_preset(default) {
            let sides: Vec<&str> = default.split("..").map(str::trim).collect();
            if sides.len() > 2 || !sides.iter().all(|side| side.is_empty() || is_date(side)) {
                problems.push(format!("{name}.defaultValue must be a period such as @this_month, or YYYY-MM-DD..YYYY-MM-DD."));
            }
        }
    }
}

/// Everything wrong with the config a tool was given. What is already `stored` like that is left alone,
/// because a panel may still hold settings from an earlier chart type.
pub fn check_config(chart_type: &str, given: &Map<String, Value>, stored: Option<&Value>) -> Vec<String> {
    let mut problems = Vec::new();
    for (key, value) in given.iter().filter(|(_, value)| !value.is_null()) {
        if stored.and_then(|config| config.get(key)) == Some(value) { continue; }
        if !knows(chart_type, key) {
            problems.push(format!("config.{key} does not exist for {chart_type}. See bitools://chart-config."));
        } else if key == "filters" {
            check_filters(value, &mut problems);
        } else if let Some(wanted) = fault(value, &OPTIONS[key]) {
            problems.push(format!("config.{key} must be {wanted}."));
        }
    }
    problems
}

/// Keeps what the new chart type understands and fills in its defaults, like the workbench does.
pub fn config_for_type(chart_type: &str, config: &Value, defaults: Map<String, Value>) -> Value {
    let mut next = defaults;
    for (key, value) in config.as_object().into_iter().flatten() {
        // These keys mean something else in another chart type.
        if knows(chart_type, key) && !["min", "max", "thresholds", "colorRange"].contains(&key.as_str()) { next.insert(key.clone(), value.clone()); }
    }
    if chart_type == "text" { next.insert("titlePosition".into(), json!("none")); }
    else if next.get("titlePosition") == Some(&json!("none")) { next.insert("titlePosition".into(), json!("top")); }
    Value::Object(next)
}

/// Whether a filter value can have an effect on this dashboard.
pub fn check_filter_value(dashboard: &Value, key: &str, value: &str) -> Result<(), String> {
    // Clearing always works, also for a filter that is gone.
    if value.is_empty() { return Ok(()); }
    let panels = || dashboard["panels"].as_array().into_iter().flatten();
    let mut keys: Vec<String> = Vec::new();
    for filter in panels().filter_map(|panel| panel.pointer("/config/filters").and_then(Value::as_array)).flatten() {
        let Some(name) = optional_str(filter, "key").or(optional_str(filter, "column")) else { continue };
        let kind = filter["type"].as_str().unwrap_or("");
        let own = if kind.ends_with("_range") { vec![format!("{name}_from"), format!("{name}_to")] } else { vec![name.to_string()] };
        if own.iter().any(|item| item == key) {
            return match kind {
                "date_range" if !is_date(value) && !is_preset(value) => Err(format!("{key} must be YYYY-MM-DD or a period such as @this_month (in both {name}_from and {name}_to).")),
                "number_range" if value.trim().parse::<f64>().is_err() => Err(format!("{key} must be a number.")),
                _ => Ok(()),
            };
        }
        for item in own { if !keys.contains(&item) { keys.push(item); } }
    }
    // A query can use a value without a filter for it.
    let placed = |sql: &str| sql.split("{{").skip(1).filter_map(|part| part.split("}}").next())
        .any(|part| part.trim().trim_start_matches('?').split(':').next().is_some_and(|name| name.trim() == key));
    if panels().any(|panel| panel["sql"].as_str().is_some_and(placed)) { return Ok(()); }
    Err(format!("This dashboard has no filter value named {key}. It has: {}.", if keys.is_empty() { "none".to_string() } else { keys.join(", ") }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::tools::panel::{default_config, CHART_TYPES};

    fn problems(chart_type: &str, config: Value) -> String {
        check_config(chart_type, config.as_object().unwrap(), None).join("\n")
    }

    #[test]
    fn every_option_is_explained_and_the_defaults_are_valid() {
        let catalog = chart_catalog();
        let keys = catalog["chartConfig"].as_object().unwrap().values().chain([&catalog["commonConfig"]]).flat_map(|keys| keys.as_array().unwrap());
        for key in keys {
            let option = &OPTIONS[key.as_str().unwrap()];
            assert!(is_text(&option["note"]) && is_text(&option["type"]), "{key}");
            if let Some(default) = option.get("default") { assert_eq!(fault(default, option), None, "{key}"); }
        }
        for key in OPTIONS.as_object().unwrap().keys() { assert!(CHART_TYPES.iter().any(|kind| knows(kind, key)), "{key}"); }
        for kind in CHART_TYPES { assert_eq!(problems(kind, default_config(kind)), "", "{kind}"); }
    }

    #[test]
    fn wrong_values_are_named_with_what_is_allowed() {
        for (kind, config, part) in [
            ("map", json!({ "mapType": "globe" }), "one of choropleth, bubble, effect, flow, heatmap"),
            ("map", json!({ "mapRegion": "japan" }), "one of indonesia, indonesia-districts, world"),
            ("mixed", json!({ "mixedConfig": [{ "column": "sales", "type": "bar" }] }), "a list of { column: number"),
            ("bar", json!({ "colour": "red" }), "config.colour does not exist for bar"),
            ("bar", json!({ "xColumn": "month" }), "zero-based column number, not a name"),
            ("bar", json!({ "sort": "down" }), "one of none, asc, desc"),
            ("bar", json!({ "stacked": "yes" }), "true or false"),
            ("line", json!({ "movingAverages": [1, 7] }), "whole numbers from 2"),
            ("candlestick", json!({ "movingAverages": 5 }), "such as [5, 10, 20]"),
            ("network", json!({ "networkLayout": "grid" }), "one of force, circular"),
            ("decomposition", json!({ "splitColumns": ["region"] }), "not names"),
            ("bar", json!({ "palette": "neon" }), "one of blue"),
            ("table", json!({ "pageSize": 900 }), "a whole number from 1 to 200"),
            ("table", json!({ "columns": ["name"] }), "not names"),
            ("table", json!({ "columnFormats": { "2": { "style": "money" } } }), "config.columnFormats must be"),
            ("table", json!({ "colorRules": [{ "column": 1, "op": "<", "value": 5, "color": "red" }] }), "good|warning|critical"),
            ("kpi", json!({ "format": { "decimal": 2 } }), "config.format must be"),
            ("gauge", json!({ "thresholds": [0.5] }), "config.thresholds must be"),
            ("text", json!({ "textStyle": "box" }), "one of section, note, callout"),
            ("filter", json!({ "filters": [{ "type": "enum", "column": "a", "options": [1], "multiple": true }] }), "filters[0].options must be a list of texts"),
        ] { let found = problems(kind, config); assert!(found.contains(part), "{part}\n{found}"); }
        assert_eq!(problems("table", json!({ "columns": [1, 0], "pageSize": 20, "colorRules": [{ "column": 1, "op": "<", "compareColumn": 2, "color": "good" }],
            "columnFormats": { "2": { "style": "currency", "currency": "IDR", "compact": true, "locale": "id-ID" } }, "clickFilter": null })), "");
        let old = json!({ "tableMode": "plain" });
        assert!(check_config("kpi", old.as_object().unwrap(), Some(&old)).is_empty());
        assert_eq!(check_config("kpi", old.as_object().unwrap(), Some(&json!({ "tableMode": "pivot" }))).len(), 1);
    }

    #[test]
    fn only_reading_queries_pass() {
        for sql in ["SELECT 1", "-- a\n/* b */ (select 1)", "WITH a AS (SELECT 1) SELECT * FROM a"] { assert!(check_sql(sql).is_ok(), "{sql}"); }
        for sql in ["DELETE FROM x", "-- SELECT\nDROP TABLE x", ""] { assert!(check_sql(sql).is_err(), "{sql}"); }
    }

    #[test]
    fn filter_values_must_reach_a_filter() {
        let dashboard = json!({ "panels": [
            { "sql": "SELECT 1 WHERE {{? code : c.code }} AND x = {{raw}}", "config": { "filters": [{ "key": "tgl", "column": "tgl", "type": "date_range" }, { "column": "city", "type": "enum" }, { "key": "n", "type": "number_range" }] } }] });
        for (key, value) in [("city", "Bogor"), ("tgl_from", "@this_month"), ("tgl_to", "2026-01-31"), ("n_from", "-1.5"), ("code", "x"), ("raw", "x"), ("gone", "")] {
            assert_eq!(check_filter_value(&dashboard, key, value), Ok(()), "{key}");
        }
        for (key, value, part) in [("kota", "Bogor", "It has: tgl_from, tgl_to, city, n_from, n_to"), ("tgl", "2026-01-01", "no filter value named tgl"), ("tgl_from", "this month", "YYYY-MM-DD"), ("n_to", "many", "a number")] {
            assert!(check_filter_value(&dashboard, key, value).unwrap_err().contains(part), "{key}");
        }
    }

    #[test]
    fn another_chart_type_drops_what_it_does_not_know() {
        let old = json!({ "columns": [1], "pageSize": 20, "max": 5, "titlePosition": "none", "palette": "teal" });
        let next = config_for_type("bar", &old, default_config("bar").as_object().cloned().unwrap());
        assert_eq!((&next["palette"], &next["titlePosition"], &next["xColumn"]), (&json!("teal"), &json!("top"), &json!(0)));
        assert!(next.get("columns").is_none() && next.get("max").is_none());
    }
}
