import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_DIRECTORY = fileURLToPath(new URL("../migrations-postgres/", import.meta.url));
const LOCK_KEY = "odysseus:postgres:schema-migrations";

function migrationFiles(directory) {
  const files = readdirSync(directory)
    .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(name))
    .sort();
  if (files.length === 0) throw new Error("No PostgreSQL migrations were found in " + directory + ".");
  const versions = files.map((name) => Number(name.slice(0, 4)));
  if (new Set(versions).size !== versions.length) throw new Error("PostgreSQL migration versions must be unique.");
  for (let index = 0; index < versions.length; index += 1) {
    if (versions[index] !== index + 1) {
      throw new Error("PostgreSQL migration versions must be contiguous from 0001; found " + files[index] + ".");
    }
  }
  return files.map((filename) => {
    const sql = readFileSync(join(directory, filename), "utf8");
    if (!sql.trim()) throw new Error("PostgreSQL migration is empty: " + filename);
    return {
      version: Number(filename.slice(0, 4)),
      filename,
      sql,
      checksum: createHash("sha256").update(sql, "utf8").digest("hex")
    };
  });
}

/**
 * Apply the isolated PostgreSQL migration history on a checked-out client.
 * Each DDL migration and its history record commit atomically.
 */
export async function applyPostgresMigrations(pool, {
  directory = DEFAULT_DIRECTORY,
  lockTimeoutMs = 5000,
  onApplied = () => {}
} = {}) {
  if (!pool || typeof pool.connect !== "function") {
    throw new TypeError("A PostgreSQL pool with connect() is required.");
  }
  if (!Number.isSafeInteger(lockTimeoutMs) || lockTimeoutMs < 0) {
    throw new TypeError("lockTimeoutMs must be a non-negative safe integer.");
  }

  const migrations = migrationFiles(resolve(directory));
  const client = await pool.connect();
  let locked = false;
  const applied = [];

  try {
    await client.query("SELECT set_config('lock_timeout', $1, false)", [lockTimeoutMs + "ms"]);
    await client.query("SELECT pg_advisory_lock(hashtext($1))", [LOCK_KEY]);
    locked = true;

    await client.query(`
      CREATE TABLE IF NOT EXISTS odysseus_schema_migrations (
        version INTEGER PRIMARY KEY,
        filename TEXT NOT NULL UNIQUE,
        checksum CHAR(64) NOT NULL,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    const existing = await client.query(
      "SELECT version, filename, checksum FROM odysseus_schema_migrations ORDER BY version"
    );
    const recorded = new Map(existing.rows.map((row) => [Number(row.version), row]));
    const expectedVersions = new Set(migrations.map((migration) => migration.version));
    for (const version of recorded.keys()) {
      if (!expectedVersions.has(version)) {
        throw new Error("PostgreSQL database contains migration version " + version + " that is absent from this release.");
      }
    }

    for (const migration of migrations) {
      const previous = recorded.get(migration.version);
      if (previous) {
        if (previous.filename !== migration.filename || previous.checksum.trim() !== migration.checksum) {
          throw new Error(
            "PostgreSQL migration checksum or filename drift detected for " +
            migration.filename + ". Create a new migration instead of editing an applied migration."
          );
        }
        continue;
      }

      await client.query("BEGIN");
      try {
        await client.query("SELECT set_config('lock_timeout', $1, true)", [lockTimeoutMs + "ms"]);
        await client.query(migration.sql);
        await client.query(
          "INSERT INTO odysseus_schema_migrations (version, filename, checksum) VALUES ($1, $2, $3)",
          [migration.version, migration.filename, migration.checksum]
        );
        await client.query("COMMIT");
        applied.push(migration.filename);
        try { onApplied(migration.filename); } catch { /* Logging must not change migration state. */ }
      } catch (error) {
        try { await client.query("ROLLBACK"); } catch { /* Preserve the original migration error. */ }
        throw new Error("PostgreSQL migration failed: " + migration.filename, { cause: error });
      }
    }

    return { applied, currentVersion: migrations.at(-1).version };
  } finally {
    try {
      if (locked) await client.query("SELECT pg_advisory_unlock(hashtext($1))", [LOCK_KEY]);
    } finally {
      try { await client.query("RESET lock_timeout"); }
      finally { client.release(); }
    }
  }
}

async function runCli() {
  if (process.env.DATABASE_PROVIDER !== "postgres") {
    throw new Error("Set DATABASE_PROVIDER=postgres explicitly before running PostgreSQL migrations.");
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");

  const { Pool } = await import("pg");
  const sslMode = (process.env.DATABASE_SSL || "require").toLowerCase();
  if (!["disable", "require"].includes(sslMode)) {
    throw new Error("DATABASE_SSL must be either 'disable' or 'require'.");
  }
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.DATABASE_POOL_MAX || 10),
    connectionTimeoutMillis: Number(process.env.DATABASE_CONNECTION_TIMEOUT_MS || 5000),
    ...(sslMode === "require" ? {
      ssl: { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" }
    } : {})
  });

  try {
    const result = await applyPostgresMigrations(pool, {
      lockTimeoutMs: Number(process.env.DATABASE_MIGRATION_LOCK_TIMEOUT_MS || 5000),
      onApplied: (filename) => process.stdout.write("Applied PostgreSQL migration " + filename + "\n")
    });
    process.stdout.write(
      "PostgreSQL schema is at version " + result.currentVersion +
      "; applied " + result.applied.length + " new migration(s).\n"
    );
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((error) => {
    process.stderr.write((error.stack || error.message || String(error)) + "\n");
    process.exitCode = 1;
  });
}
