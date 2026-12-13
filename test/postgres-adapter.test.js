import test from "node:test";
import assert from "node:assert/strict";
import { createPostgresDatabase, toPostgresSql } from "../src/adapters/postgres-d1.js";

function makeResult(rows = [], rowCount = rows.length) {
  return { rows, rowCount };
}

test("PostgreSQL placeholder lexer rewrites parameters but preserves literals and comments", () => {
  const sql = "SELECT ?, '?' AS literal, \"?\" AS identifier -- ?\nWHERE id = ? /* ? /* nested ? */ ? */";
  assert.equal(
    toPostgresSql(sql),
    "SELECT $1, '?' AS literal, \"?\" AS identifier -- ?\nWHERE id = $2 /* ? /* nested ? */ ? */"
  );
});

test("PostgreSQL placeholder lexer preserves escaped E-string contents", () => {
  const sql = String.raw`SELECT E'escaped\' ?' , ?`;
  assert.equal(toPostgresSql(sql), String.raw`SELECT E'escaped\' ?' , $1`);
});

test("PostgreSQL placeholder lexer preserves dollar-quoted bodies", () => {
  assert.equal(
    toPostgresSql("SELECT $body$ ? -- literal $body$, ?"),
    "SELECT $body$ ? -- literal $body$, $1"
  );
  assert.equal(toPostgresSql("SELECT $$?$$, ?"), "SELECT $$?$$, $1");
});

test("PostgreSQL adapter maps first, all and run to the application result contract", async () => {
  const calls = [];
  const pool = {
    async query(sql, args) {
      calls.push({ sql, args });
      if (sql.startsWith("SELECT")) return makeResult([{ id: "u1", name: "Ada" }]);
      return makeResult([], 1);
    },
    async connect() { throw new Error("connect not expected"); },
    async end() {}
  };
  const db = createPostgresDatabase(pool);
  assert.deepEqual(await db.prepare("SELECT id, name FROM users WHERE id = ?").bind("u1").first(), { id: "u1", name: "Ada" });
  assert.equal(await db.prepare("SELECT id, name FROM users WHERE id = ?").bind("u1").first("name"), "Ada");
  assert.deepEqual((await db.prepare("SELECT id, name FROM users").all()).results, [{ id: "u1", name: "Ada" }]);
  const inserted = await db.prepare("INSERT INTO users (id) VALUES (?)").bind("u2").run();
  assert.equal(inserted.meta.changes, 1);
  assert.equal(inserted.meta.last_row_id, null);
  assert.deepEqual(calls[0], { sql: "SELECT id, name FROM users WHERE id = $1", args: ["u1"] });
});

test("PostgreSQL batch executes in one transaction and returns normalized results", async () => {
  const calls = [];
  let released = false;
  const pool = {
    async query() { throw new Error("batch must use a checked-out connection"); },
    async connect() {
      return {
        async query(sql, args) {
          calls.push({ sql, args });
          return makeResult([], sql.startsWith("INSERT") ? 1 : 0);
        },
        release() { released = true; }
      };
    }
  };
  const db = createPostgresDatabase(pool);
  const results = await db.batch([
    db.prepare("INSERT INTO users (id) VALUES (?)").bind("u1"),
    db.prepare("UPDATE users SET display_name = ? WHERE id = ?").bind("Ada", "u1")
  ]);
  assert.deepEqual(calls.map((call) => call.sql), [
    "BEGIN",
    "INSERT INTO users (id) VALUES ($1)",
    "UPDATE users SET display_name = $1 WHERE id = $2",
    "COMMIT"
  ]);
  assert.equal(results[0].meta.changes, 1);
  assert.equal(released, true);
});

test("PostgreSQL batch rolls back and releases its connection after a statement failure", async () => {
  const calls = [];
  let released = false;
  const failure = new Error("constraint violation");
  const pool = {
    async query() {},
    async connect() {
      return {
        async query(sql) {
          calls.push(sql);
          if (sql.startsWith("INSERT")) throw failure;
          return makeResult();
        },
        release() { released = true; }
      };
    }
  };
  const db = createPostgresDatabase(pool);
  await assert.rejects(
    db.batch([db.prepare("INSERT INTO users (id) VALUES (?)").bind("u1")]),
    (error) => error === failure
  );
  assert.deepEqual(calls, ["BEGIN", "INSERT INTO users (id) VALUES ($1)", "ROLLBACK"]);
  assert.equal(released, true);
});

test("PostgreSQL adapter validates the pool and closes it gracefully", async () => {
  assert.throws(() => createPostgresDatabase({}), /pool with query\(\) and connect\(\)/);
  let closed = false;
  const pool = { query() {}, connect() {}, async end() { closed = true; } };
  await createPostgresDatabase(pool).close();
  assert.equal(closed, true);
});

test("PostgreSQL adapter converts safe bigint aggregates to JSON numbers without losing large values", async () => {
  const pool = {
    async query() {
      return {
        rows: [{ total: "9001", oversized: "9007199254740993" }],
        rowCount: 1,
        fields: [
          { name: "total", dataTypeID: 20 },
          { name: "oversized", dataTypeID: 20 }
        ]
      };
    },
    async connect() { throw new Error("connect not expected"); }
  };
  const db = createPostgresDatabase(pool);
  const row = await db.prepare("SELECT COUNT(*) AS total").first();
  assert.equal(row.total, 9001);
  assert.equal(row.oversized, "9007199254740993");
});
