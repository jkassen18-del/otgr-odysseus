import { createD1CompatibleDatabase } from "./libsql-d1.js";
import { createPostgresDatabase } from "./postgres-d1.js";

const SUPPORTED_DATABASE_PROVIDERS = Object.freeze(["d1", "libsql", "postgres"]);

function assertD1CompatibleDatabase(database, provider) {
  if (!database || typeof database.prepare !== "function" || typeof database.batch !== "function") {
    throw new TypeError("The " + provider + " database provider must expose prepare() and batch().");
  }
  return database;
}

/**
 * Resolve a configured database implementation to the D1-compatible query
 * contract currently consumed by the application.
 *
 * This is an adapter boundary, not a claim that SQLite SQL is portable to
 * PostgreSQL. A new SQL dialect needs its own query and migration work.
 */
export function createDatabaseProvider({ provider, binding, client } = {}) {
  if (!SUPPORTED_DATABASE_PROVIDERS.includes(provider)) {
    throw new Error(
      "Unsupported DATABASE_PROVIDER '" + String(provider) +
      "'. Supported providers: " + SUPPORTED_DATABASE_PROVIDERS.join(", ") + "."
    );
  }

  if (provider === "d1") {
    return assertD1CompatibleDatabase(binding, provider);
  }

  if (provider === "postgres") {
    return createPostgresDatabase(client);
  }

  if (!client) {
    throw new TypeError("A libSQL client is required for DATABASE_PROVIDER=libsql.");
  }

  return assertD1CompatibleDatabase(createD1CompatibleDatabase(client), provider);
}

export { SUPPORTED_DATABASE_PROVIDERS };
