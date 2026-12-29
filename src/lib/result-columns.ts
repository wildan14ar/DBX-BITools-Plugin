import type { QueryResult } from "../types";

export function resultColumns(result?: QueryResult): string[] {
  const columns = result?.columns ?? [];
  const names = columns.map((column, index) => {
    const name = typeof column === "string" ? column : column?.name;
    return name?.trim() ? name : `Column ${index + 1}`;
  });
  if (names.length) return names;
  return (result?.rows?.[0] ?? []).map((_, index) => `Column ${index + 1}`);
}
