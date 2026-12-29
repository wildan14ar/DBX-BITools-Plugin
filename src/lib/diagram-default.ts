/** `{x}` and `{{x}}` are shapes in Mermaid, so its placeholders have a dollar sign. */
export const DIAGRAM_PLACEHOLDER = /\$\{([^{}]+)\}/g;

export const DEFAULT_DIAGRAM = `flowchart LR
  A["Order"] --> B{"Paid?"}
  B -->|Yes| C["Ship"]
  B -->|No| D["Remind"]`;

/** Whether a diagram has `${column}` placeholders, so that its panel needs a query. */
export const fillsDiagram = (text: string | undefined) => (text ?? "").search(DIAGRAM_PLACEHOLDER) >= 0;
