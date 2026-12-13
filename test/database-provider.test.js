import test from "node:test";
import assert from "node:assert/strict";
import { createDatabaseProvider, SUPPORTED_DATABASE_PROVIDERS } from "../src/adapters/database-provider.js";

test("database provider registry exposes only implemented providers", () => {
  assert.deepEqual(SUPPORTED_DATABASE_PROVIDERS, ["d1", "libsql"]);
});

test("D1 provider returns the validated runtime binding", () => {
  const binding = { prepare() {}, batch() {} };
  assert.equal(createDatabaseProvider({ provider: "d1", binding }), binding);
});

test("libSQL provider wraps the client in the application's D1-compatible contract", () => {
  const client = { execute: async () => ({ columns: [], rows: [] }), batch: async () => [] };
  const database = createDatabaseProvider({ provider: "libsql", client });
  assert.equal(typeof database.prepare, "function");
  assert.equal(typeof database.batch, "function");
  assert.equal(typeof database.close, "function");
});

test("provider registry rejects unimplemented PostgreSQL instead of silently misconfiguring it", () => {
  assert.throws(
    () => createDatabaseProvider({ provider: "postgres" }),
    /Unsupported DATABASE_PROVIDER 'postgres'.*d1, libsql/
  );
});

test("provider registry validates required provider configuration", () => {
  assert.throws(() => createDatabaseProvider({ provider: "d1" }), /must expose prepare\(\) and batch\(\)/);
  assert.throws(() => createDatabaseProvider({ provider: "libsql" }), /libSQL client is required/);
  assert.throws(() => createDatabaseProvider({}), /Unsupported DATABASE_PROVIDER/);
});
