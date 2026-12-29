# Skill: Mermaid diagrams

Use chartType `mermaid` to show how something fits together: a process, a handover between teams, how tables relate, a plan. For amounts use the other charts: bar, line, funnel or sankey read better.

## 1. Pick the kind
| To show | First line of config.diagram |
| --- | --- |
| Steps of a process, decisions, data flow | `flowchart LR` (left to right) or `flowchart TD` (top down) |
| Who calls or asks whom, in order | `sequenceDiagram` |
| Tables and their relations | `erDiagram` |
| Tasks with start and end dates | `gantt` |
| Statuses and what changes them | `stateDiagram-v2` |
| A topic or an organisation split into parts | `mindmap` |
| Events by period | `timeline` |

For hundreds of people who report to each other use chartType `tree`; its branches fold.

## 2. Write it
- Put every text in double quotes: `A["Order (paid)"] -->|"yes"| B["Ship"]`. Ids are plain letters, digits and underscores.
- Keep it to about 25 boxes. Split a larger process into two panels.
- A diagram shrinks until it fits, so its shape decides whether the text can be read. With more than about 8 boxes beside or below each other a flowchart becomes too long: use `mindmap` for groups with their parts, because it spreads to both sides, or show fewer rows.
- Leave out `style`, `classDef`, colors and themes: the panel follows the DBX light or dark theme, and config.palette picks the color.
- Links, `click` and HTML tags do nothing in a panel. `<br>` is allowed for a line break.
- Give the panel w=6 to 12 and h=5 or more. A diagram is made to fit; readers zoom with buttons and drag.

## 3. Fill it from a query
Without placeholders the panel needs no sql and no targetConnection. `${column}` takes a value of the result; then both are needed.

- A line with a placeholder is written once for every row. Lines with placeholders right below each other form one block per row.
- A line that would be the same again is written once, so a repeated box or arrow appears once. To draw every row, include something that differs, such as a number.
- A more indented line repeats within the group above it. Sort the query by that group.
- `${name}` writes the value as text and `${name:id}` as a safe id. Use both for a box: `${team:id}["${team}"]`.
- Empty values: inside quotes a dash is shown; outside quotes the line is left out, so a missing manager gives no arrow.
- Column names ignore case. An unknown name is an error that lists the columns there are.
- Write `${column}` with the dollar sign. `{x}` and `{{x}}` are shapes in Mermaid, and `{{x}}` in sql is a filter value.
- Return few rows: aggregate in SQL and leave out rare paths.

Process with counts, from `SELECT from_status, to_status, COUNT(*) AS n FROM order_log GROUP BY from_status, to_status`:

```mermaid
flowchart LR
  ${from_status:id}["${from_status}"] -->|"${n}"| ${to_status:id}["${to_status}"]
```

Who reports to whom, from `SELECT id, name, title, manager_id FROM employees`:

```mermaid
flowchart TD
  e${id}["${name}<br>${title}"]
  e${manager_id} --> e${id}
```

Plan, from `SELECT team, task, start_date, end_date FROM tasks ORDER BY team, start_date` (dates as YYYY-MM-DD):

```mermaid
gantt
  dateFormat YYYY-MM-DD
  section ${team}
    ${task} :${start_date}, ${end_date}
```

Organisation, from `SELECT division, team FROM teams ORDER BY division`:

```mermaid
mindmap
  root("Company")
    ${division:id}["${division}"]
      ${team:id}["${team}"]
```

Foreign keys, from the catalog of the database with one row per key:

```mermaid
erDiagram
  ${parent_table:id}["${parent_table}"]
  ${child_table:id}["${child_table}"]
  ${parent_table:id} ||--o{ ${child_table:id} : "${column_name}"
```

## 4. Check it
Every diagram is drawn as a test before it is saved, with a made-up row for the placeholders. When it has a mistake, or uses a column that the SQL does not name, the tool refuses it with the line and saves nothing: correct the text and call the tool again. To test without saving, use bitools_build_dashboard with validateOnly.

Then call bitools_get_panel_status, because the real rows can still differ. `ok` means the diagram was drawn; `error` gives the line and what was expected there. Line numbers count after the rows were filled in. Fix the text with bitools_update_panel and check again.

A diagram drawn by hand does not change with the data. State in the title or a text panel when it was last true, and do not present a process you guessed as how the company works: ask the user to confirm it.
