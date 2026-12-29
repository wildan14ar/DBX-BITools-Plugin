import { resultColumns, resultRows } from "../lib/chart";
import type { QueryResult } from "../types";

const PLACEHOLDER = /\{([^{}]+)\}/g;

/** Whether a text has `{column}` placeholders, so that its panel needs a query. */
export const hasPlaceholders = (text: string | undefined) => (text ?? "").search(PLACEHOLDER) >= 0;

/**
 * Replaces `{column}` placeholders in `text` with values from the first row.
 * Column names are matched case-insensitively. Unmatched placeholders stay as-is.
 */
export function applyTemplate(text: string, result: QueryResult | undefined): string {
  if (!text || !result?.rows?.length) return text;
  const columns = resultColumns(result);
  const row = result.rows[0];
  return text.replace(PLACEHOLDER, (match, name: string) => {
    const trimmed = name.trim();
    const idx = columns.findIndex((col) => col.toLowerCase() === trimmed.toLowerCase());
    if (idx < 0) return match; // leave unknown placeholders as-is
    const value = row[idx];
    return value === null || value === undefined ? "" : String(value);
  });
}

/** Lists the column names available for `{…}` placeholders. */
export function templateColumns(result: QueryResult | undefined): string[] {
  if (!result?.rows?.length) return [];
  return resultColumns(result).filter((name) => name.trim() !== "");
}
