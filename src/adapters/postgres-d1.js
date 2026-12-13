function toPostgresSql(sql) {
  if (typeof sql !== "string" || !sql.trim()) {
    throw new TypeError("SQL must be a non-empty string.");
  }

  let output = "";
  let parameter = 0;
  let state = "normal";
  let blockDepth = 0;
  let dollarDelimiter = null;

  for (let index = 0; index < sql.length; index += 1) {
    const character = sql[index];
    const next = sql[index + 1];

    if (state === "single-escape") {
      output += character;
      if (character === "\\" && next !== undefined) {
        output += next;
        index += 1;
      } else if (character === "'" && next === "'") {
        output += next;
        index += 1;
      } else if (character === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "single") {
      output += character;
      if (character === "'" && next === "'") {
        output += next;
        index += 1;
      } else if (character === "'") {
        state = "normal";
      }
      continue;
    }

    if (state === "double") {
      output += character;
      if (character === '"' && next === '"') {
        output += next;
        index += 1;
      } else if (character === '"') {
        state = "normal";
      }
      continue;
    }

    if (state === "line-comment") {
      output += character;
      if (character === "\n") state = "normal";
      continue;
    }

    if (state === "block-comment") {
      if (character === "/" && next === "*") {
        output += "/*";
        index += 1;
        blockDepth += 1;
      } else if (character === "*" && next === "/") {
        output += "*/";
        index += 1;
        blockDepth -= 1;
        if (blockDepth === 0) state = "normal";
      } else {
        output += character;
      }
      continue;
    }

    if (state === "dollar-quote") {
      if (sql.startsWith(dollarDelimiter, index)) {
        output += dollarDelimiter;
        index += dollarDelimiter.length - 1;
        state = "normal";
      } else {
        output += character;
      }
      continue;
    }

    if (character === "'") {
      output += character;
      const prefix = sql[index - 1];
      const prefixBoundary = index < 2 || !/[A-Za-z0-9_$]/.test(sql[index - 2]);
      state = (prefix === "E" || prefix === "e") && prefixBoundary ? "single-escape" : "single";
    } else if (character === '"') {
      output += character;
      state = "double";
    } else if (character === "-" && next === "-") {
      output += "--";
      index += 1;
      state = "line-comment";
    } else if (character === "/" && next === "*") {
      output += "/*";
      index += 1;
      state = "block-comment";
      blockDepth = 1;
    } else if (character === "$") {
      const match = sql.slice(index).match(/^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/);
      if (match) {
        dollarDelimiter = match[0];
        output += dollarDelimiter;
        index += dollarDelimiter.length - 1;
        state = "dollar-quote";
      } else {
        output += character;
      }
    } else if (character === "?") {
      parameter += 1;
      output += "$" + parameter;
    } else {
      output += character;
    }
  }

  return output;
}

function normalizeResult(result) {
  const int8Fields = (result.fields || []).filter((field) => field.dataTypeID === 20);
  const rows = Array.isArray(result.rows) ? result.rows.map((row) => {
    if (!int8Fields.length) return row;
    const normalized = { ...row };
    for (const field of int8Fields) {
      const value = normalized[field.name];
      if (typeof value === "string") {
        const parsed = Number(value);
        if (Number.isSafeInteger(parsed)) normalized[field.name] = parsed;
      }
    }
    return normalized;
  }) : [];
  return {
    results: rows,
    success: true,
    meta: {
      changes: Number(result.rowCount ?? 0),
      last_row_id: null
    }
  };
}

/**
 * Adapt node-postgres Pool to the application's prepared-statement contract.
 * Values are always passed separately to pg; only positional placeholders are
 * rewritten, using a lexer that leaves SQL literals and comments untouched.
 */
export function createPostgresDatabase(pool) {
  if (!pool || typeof pool.query !== "function" || typeof pool.connect !== "function") {
    throw new TypeError("A compatible PostgreSQL pool with query() and connect() is required.");
  }

  function prepare(sql) {
    if (typeof sql !== "string" || !sql.trim()) {
      throw new TypeError("SQL must be a non-empty string.");
    }

    const statement = {
      sql,
      args: [],
      bind(...args) {
        this.args = args;
        return this;
      },
      async first(column) {
        const result = normalizeResult(await pool.query(toPostgresSql(this.sql), this.args));
        const row = result.results[0] ?? null;
        return column && row ? row[column] ?? null : row;
      },
      async all() {
        return normalizeResult(await pool.query(toPostgresSql(this.sql), this.args));
      },
      async run() {
        return normalizeResult(await pool.query(toPostgresSql(this.sql), this.args));
      }
    };

    return statement;
  }

  return {
    prepare,
    async batch(statements) {
      if (!Array.isArray(statements) || statements.some((statement) =>
        typeof statement?.sql !== "string" || !Array.isArray(statement.args)
      )) {
        throw new TypeError("Database batches must contain bound prepared statements.");
      }

      const connection = await pool.connect();
      const results = [];
      let transactionStarted = false;
      try {
        await connection.query("BEGIN");
        transactionStarted = true;
        for (const statement of statements) {
          const result = await connection.query(toPostgresSql(statement.sql), statement.args);
          results.push(normalizeResult(result));
        }
        await connection.query("COMMIT");
        transactionStarted = false;
        return results;
      } catch (error) {
        if (transactionStarted) {
          try {
            await connection.query("ROLLBACK");
          } catch {
            // Preserve the original statement/commit error.
          }
        }
        throw error;
      } finally {
        connection.release();
      }
    },
    close() {
      return typeof pool.end === "function" ? pool.end() : undefined;
    }
  };
}

export { toPostgresSql };
