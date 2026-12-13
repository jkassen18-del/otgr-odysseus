import test from "node:test";
import assert from "node:assert/strict";
import { createD1CompatibleDatabase } from "../src/adapters/libsql-d1.js";

function result(columns, rows, rowsAffected = 0, lastInsertRowid = undefined) {
  return { columns, rows, rowsAffected, lastInsertRowid };
}
test("libSQL adapter exposes D1 first/all/run result shapes", async () => {
  const calls = [];
  const client = {
    async execute(statement) {
      calls.push(statement);
      if (statement.sql.startsWith("SELECT")) return result(["id", "name"], [["u1", "Ada"]]);
      return result([], [], 1, 12n);
    },
    async batch() { return []; }
  };
  const db = createD1CompatibleDatabase(client);
  assert.deepEqual(await db.prepare("SELECT id, name FROM users WHERE id = ?").bind("u1").first(), { id: "u1", name: "Ada" });
  assert.equal(await db.prepare("SELECT id, name FROM users WHERE id = ?").bind("u1").first("name"), "Ada");
  assert.deepEqual((await db.prepare("SELECT id, name FROM users").all()).results, [{ id: "u1", name: "Ada" }]);
  const inserted = await db.prepare("INSERT INTO users (id) VALUES (?)").bind("u2").run();
  assert.equal(inserted.meta.changes, 1);
  assert.equal(inserted.meta.last_row_id, "12");
  assert.equal(calls.length, 4);
});
test("libSQL adapter submits batches as a single write batch", async () => {
  let submitted; let mode;
  const client = {
    async execute() { return result([], []); },
    async batch(statements, batchMode) {
      submitted = statements; mode = batchMode;
      return [result([], [], 1), result([], [], 1)];
    }
  };
  const db = createD1CompatibleDatabase(client);
  const results = await db.batch([
    db.prepare("INSERT INTO a (id) VALUES (?)").bind("a1"),
    db.prepare("INSERT INTO b (id) VALUES (?)").bind("b1")
  ]);
  assert.equal(mode, "write");
  assert.equal(submitted.length, 2);
  assert.deepEqual(submitted[0].args, ["a1"]);
  assert.equal(results[0].meta.changes, 1);
});
test("libSQL adapter rejects malformed clients and unbound batches", async () => {
  assert.throws(() => createD1CompatibleDatabase({}), /compatible libSQL client/);
  const db = createD1CompatibleDatabase({ execute: async () => result([], []), batch: async () => [] });
  await assert.rejects(db.batch([{ sql: "SELECT 1" }]), /bound prepared statements/);
});
