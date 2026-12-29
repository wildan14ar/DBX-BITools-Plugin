//! Checks a Mermaid diagram before it is saved, by drawing it with Mermaid
//! itself in a small JavaScript runtime. The script is made by `bun run build:checker`.
use std::thread;
use std::time::{Duration, Instant};

use rquickjs::{CatchResultExt, Context, Function, Promise, Runtime};

const SCRIPT: &str = include_str!("../generated/diagram-check.js");
const STACK_BYTES: usize = 16 * 1024 * 1024;
const MEMORY_BYTES: usize = 512 * 1024 * 1024;
const TIME_LIMIT: Duration = Duration::from_secs(20);

/// The mistake in a diagram, with its line; None when it can be drawn.
pub fn problem(diagram: &str) -> Option<String> {
    let diagram = diagram.to_string();
    // The parsers call themselves deeply, which needs more stack than a worker has.
    let checked = thread::Builder::new().stack_size(STACK_BYTES).spawn(move || check(&diagram)).ok()?.join();
    match checked {
        Ok(Ok(text)) => Some(text).filter(|text| !text.is_empty()),
        Ok(Err(error)) => Some(format!("It could not be checked: {error} Make it smaller.")),
        Err(_) => Some("It could not be checked. Make it smaller.".to_string()),
    }
}

fn check(diagram: &str) -> Result<String, String> {
    let runtime = Runtime::new().map_err(|error| error.to_string())?;
    runtime.set_max_stack_size(STACK_BYTES / 2);
    runtime.set_memory_limit(MEMORY_BYTES);
    let deadline = Instant::now() + TIME_LIMIT;
    runtime.set_interrupt_handler(Some(Box::new(move || Instant::now() > deadline)));
    let context = Context::full(&runtime).map_err(|error| error.to_string())?;
    context.with(|ctx| {
        ctx.eval::<(), _>(SCRIPT).catch(&ctx).map_err(|error| error.to_string())?;
        let problem: Function = ctx.globals().get("diagramProblem").catch(&ctx).map_err(|error| error.to_string())?;
        let promise: Promise = problem.call((diagram,)).catch(&ctx).map_err(|error| error.to_string())?;
        promise.finish::<String>().catch(&ctx).map_err(|error| error.to_string())
    })
}

/// The names in `${column}` placeholders, without `:id`.
fn columns(diagram: &str) -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    for rest in diagram.split("${").skip(1) {
        let Some(end) = rest.find(['{', '}']).filter(|end| rest[*end..].starts_with('}')) else { continue };
        let name = rest[..end].trim().to_lowercase();
        let name = name.strip_suffix(":id").unwrap_or(&name).trim().to_string();
        if !name.is_empty() && !names.contains(&name) { names.push(name); }
    }
    names
}

/// A placeholder whose name is nowhere in the SQL cannot be a column of its result,
/// unless the query takes every column of a table.
pub fn missing_columns(diagram: &str, sql: &str) -> Option<String> {
    let sql = sql.to_lowercase();
    let everything = sql.match_indices('*').any(|(at, _)| {
        let before = sql[..at].trim_end();
        before.ends_with(',') || before.ends_with('.') || before.ends_with("select") || before.ends_with("distinct") || before.ends_with("all")
    });
    if everything { return None; }
    let missing: Vec<String> = columns(diagram).into_iter().filter(|name| !sql.contains(name.as_str())).collect();
    (!missing.is_empty()).then(|| format!("the sql returns no column named {}; the ${{column}} placeholders in config.diagram take the names of its result columns.", missing.join(", ")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mistakes_are_found_before_saving() {
        assert_eq!(problem("flowchart LR\n  a[\"${name}\"] --> b{\"x\"}"), None);
        assert_eq!(problem("gantt\n  dateFormat YYYY-MM-DD\n  section ${team}\n    ${task} :${from}, ${to}"), None);
        assert!(problem("flowchart LR\n  A --> B\n  C[[ --> D").unwrap().contains("line 3"));
        assert!(problem("Order -> Ship").unwrap().contains("The first line must name"));
        assert!(problem("").unwrap().contains("empty"));
    }

    #[test]
    fn placeholders_must_be_in_the_sql() {
        let diagram = "flowchart LR\n ${Source:id}[\"${source}\"] --> x[\"${n}\"]";
        assert_eq!(missing_columns(diagram, "SELECT source, COUNT(*) AS n FROM t"), None);
        assert_eq!(missing_columns(diagram, "SELECT t.* FROM t"), None);
        assert_eq!(missing_columns(diagram, "select distinct * from t"), None);
        assert!(missing_columns(diagram, "SELECT asal, COUNT(*) AS n FROM t").unwrap().contains("named source;"));
        assert_eq!(missing_columns("flowchart LR\n a{x} --> b", "SELECT 1"), None);
    }
}
