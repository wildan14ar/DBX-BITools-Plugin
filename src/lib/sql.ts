// queryData has no parameter binding, so values injected into a SQL template
// must be escaped as literals. The host still enforces a read-only classifier.
export function escapeSqlLiteral(value: string): string {
  return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

export function renderSql(sql: string, values: Record<string, string>): string {
  return sql.replace(/\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g, (_match, key: string) =>
    escapeSqlLiteral(values[key] ?? "")
  );
}
