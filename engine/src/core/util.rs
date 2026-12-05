use dbx_plugin_sdk::PluginError;
use serde_json::{json, Value};

pub fn required_str<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| format!("Missing or empty argument: {key}"))
}

pub fn optional_str<'a>(args: &'a Value, key: &str) -> Option<&'a str> {
    args.get(key).and_then(Value::as_str).map(str::trim).filter(|value| !value.is_empty())
}

pub fn arg_i64(args: &Value, key: &str, min: i64, max: i64) -> Result<i64, String> {
    let value = args.get(key).and_then(Value::as_i64).ok_or_else(|| format!("Missing or invalid integer: {key}"))?;
    if value < min || value > max {
        Err(format!("{key} must be between {min} and {max}"))
    } else {
        Ok(value)
    }
}

pub fn tool_text(text: &str, is_error: bool) -> Value {
    json!({ "content": [{ "type": "text", "text": text }], "isError": is_error })
}

pub fn tool_value(value: &Value) -> Value {
    let text = serde_json::to_string_pretty(value).unwrap_or_else(|_| value.to_string());
    tool_text(&text, false)
}

pub fn connection_id(params: &Value) -> Result<&str, PluginError> {
    params
        .get("connection")
        .and_then(|connection| connection.get("id"))
        .and_then(Value::as_str)
        .ok_or_else(|| PluginError::new(-32602, "Missing connection id"))
}
