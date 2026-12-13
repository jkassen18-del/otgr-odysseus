import test from "node:test";
import assert from "node:assert/strict";
import { createDatabaseProvider, SUPPORTED_DATABASE_PROVIDERS } from "../src/adapters/database-provider.js";

test("database provider registry exposes only implemented providers", () => {
  assert.deepEqual(SUPPORTED_DATABASE_PROVIDERS, ["d1", "libsql", "postgres"]);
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

test("PostgreSQL provider wraps a compatible pool", () => {
  const pool = {
    query: async () => ({ rows: [], rowCount: 0 }),
    connect: async () => ({ query: async () => ({ rows: [], rowCount: 0 }), release() {} }),
    end: async () => {}
  };
  const database = createDatabaseProvider({ provider: "postgres", client: pool });
  assert.equal(typeof database.prepare, "function");
  assert.equal(typeof database.batch, "function");
  assert.equal(typeof database.close, "function");
});

test("provider registry validates required provider configuration", () => {
  assert.throws(() => createDatabaseProvider({ provider: "d1" }), /must expose prepare\(\) and batch\(\)/);
  assert.throws(() => createDatabaseProvider({ provider: "libsql" }), /libSQL client is required/);
  assert.throws(() => createDatabaseProvider({}), /Unsupported DATABASE_PROVIDER/);
});
