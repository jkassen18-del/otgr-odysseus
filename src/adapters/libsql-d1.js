function mapRows(result) {
  return (result.rows || []).map((row) => Object.fromEntries(
    (result.columns || []).map((column, index) => [column, row[index]])
  ));
}
function normalizeResult(result) {
  return { results: mapRows(result), success: true, meta: {
    changes: Number(result.rowsAffected || 0),
    last_row_id: result.lastInsertRowid == null ? null : String(result.lastInsertRowid)
  }};
}
/** Adapt libSQL to the D1 query surface used by the application. */
export function createD1CompatibleDatabase(client) {
  if (!client || typeof client.execute !== "function" || typeof client.batch !== "function") {
    throw new TypeError("A compatible libSQL client is required.");
  }
  function prepare(sql) {
    if (typeof sql !== "string" || !sql.trim()) throw new TypeError("SQL must be a non-empty string.");
    return {
      sql, args: [],
      bind(...args) { this.args = args; return this; },
      async first(column) {
        const result = normalizeResult(await client.execute({ sql: this.sql, args: this.args }));
        const row = result.results[0] ?? null;
        return column && row ? row[column] ?? null : row;
      },
      async all() { return normalizeResult(await client.execute({ sql: this.sql, args: this.args })); },
      async run() { return normalizeResult(await client.execute({ sql: this.sql, args: this.args })); }
    };
  }
  return {
    prepare,
    async batch(statements) {
      if (!Array.isArray(statements) || statements.some((s) => !s?.sql || !Array.isArray(s.args))) {
        throw new TypeError("Database batches must contain bound prepared statements.");
      }
      const results = await client.batch(statements.map(({ sql, args }) => ({ sql, args })), "write");
      return results.map(normalizeResult);
    },
    close() { return typeof client.close === "function" ? client.close() : undefined; }
  };
}
