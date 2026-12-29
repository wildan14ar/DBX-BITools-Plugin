# Mermaid diagrams

The **Diagram** chart (`mermaid`) draws [Mermaid](https://mermaid.js.org/) text: flowcharts, sequence, ER, Gantt and state diagrams, mind maps, timelines and more. Mermaid is part of the plugin, so diagrams work offline.

Use it for how things fit together. For amounts, a bar, funnel or sankey reads better.

## By hand

Choose **Diagram** in Chart Config and type the text, or start from an example. This needs no query and no connection.

```
flowchart LR
  A["Order"] --> B{"Paid?"}
  B -->|Yes| C["Ship"]
  B -->|No| D["Remind"]
```

## From a query

Write `${column}` where a value belongs. The connection and query fields appear once the diagram has one.

```sql
SELECT from_status, to_status, COUNT(*) AS n
FROM order_log GROUP BY from_status, to_status
```

```
flowchart LR
  ${from_status:id}["${from_status}"] -->|"${n}"| ${to_status:id}["${to_status}"]
```

| Rule | |
| --- | --- |
| Rows | A line with a placeholder is written once per row. Such lines right below each other form one block per row. |
| Repeats | A line that would be the same again is written once. |
| Groups | A more indented line repeats within the group above it. Sort the query by that group. |
| Text and ids | `"${name}"` in quotes is text; `${name:id}` is an id that Mermaid always accepts. |
| Empty values | A dash inside quotes. Outside quotes the line is left out, so no manager means no arrow. |
| Dollar sign | `{x}` and `{{x}}` are shapes in Mermaid. In the SQL, `{{x}}` is still a filter value. |

Dashboard filters work through the query, as in any other chart. Values are always written as text: data cannot add boxes, styles or links.

Tasks per team, sorted by team:

```
gantt
  dateFormat YYYY-MM-DD
  section ${team}
    ${task} :${start_date}, ${end_date}
```

## Looking around

A diagram is made to fit its panel. Zoom with **+**, **−** and **⟲** and drag to move; the mouse wheel scrolls the dashboard. *Zoom and move* turns the buttons off. Exports (PNG, PDF and HTML) wait until every diagram is drawn and show what is visible in the panel; in an HTML page a diagram stays sharp at any size.

## Limits

- Colors follow the DBX theme and the palette of the chart.
- The diagram is shown as a picture: links, `click`, scripts and web images do nothing.
- A mistake is shown on the panel with its line. Lines are counted after the rows were filled in.
- For large organisations use the **Org Chart**, whose branches fold.

## For AI tools

`bitools://skills/mermaid` has the rules and examples, `mermaidNote` in `bitools://chart-config` the short version. AI tools cannot save a broken diagram: the engine draws it with Mermaid first, and refuses a mistake with its line, or a placeholder that the SQL has no column for. This also works while BITools is closed. The keys are `diagram`, `palette` and `roam`. `bitools_get_panel_status` reports `ok` once a diagram was drawn, or the error with its line.
