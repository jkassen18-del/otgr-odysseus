import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { applyPostgresMigrations } from "../scripts/migrate-postgres.mjs";

const migrationDirectory = fileURLToPath(new URL("../migrations-postgres/", import.meta.url));

function makeFakePool() {
  const applied = new Map();
  const calls = [];
  let transactionSnapshot;
  const client = {
    async query(sql, args = []) {
      calls.push({ sql: String(sql).trim(), args });
      const normalized = String(sql).trim();
      if (normalized === "BEGIN") {
        transactionSnapshot = new Map(applied);
        return { rows: [], rowCount: null };
      }
      if (normalized === "COMMIT") {
        transactionSnapshot = undefined;
        return { rows: [], rowCount: null };
      }
      if (normalized === "ROLLBACK") {
        if (transactionSnapshot) {
          applied.clear();
          for (const [key, value] of transactionSnapshot) applied.set(key, value);
        }
        transactionSnapshot = undefined;
        return { rows: [], rowCount: null };
      }
      if (normalized.startsWith("SELECT version, filename, checksum")) {
        return { rows: [...applied.values()], rowCount: applied.size };
      }
      if (normalized.startsWith("INSERT INTO odysseus_schema_migrations")) {
        const [version, filename, checksum] = args;
        applied.set(Number(version), { version: Number(version), filename, checksum });
        return { rows: [], rowCount: 1 };
      }
      if (normalized.includes("FAIL_MIGRATION")) throw new Error("simulated DDL failure");
      return { rows: [], rowCount: 0 };
    },
    release() {}
  };
  return {
    applied,
    calls,
    async connect() { return client; },
    async end() {}
  };
}

test("PostgreSQL migration runner applies each migration once and records SHA-256 checksums", async () => {
  const pool = makeFakePool();
  const directory = mkdtempSync(join(tmpdir(), "odysseus-pg-migrations-"));
  try {
    writeFileSync(join(directory, "0001_initial.sql"), "CREATE TABLE example (id TEXT PRIMARY KEY);");
    writeFileSync(join(directory, "0002_more.sql"), "ALTER TABLE example ADD COLUMN label TEXT;");
    const first = await applyPostgresMigrations(pool, { directory });
    assert.deepEqual(first.applied, ["0001_initial.sql", "0002_more.sql"]);
    assert.equal(first.currentVersion, 2);
    assert.equal(pool.applied.size, 2);

    const second = await applyPostgresMigrations(pool, { directory });
    assert.deepEqual(second.applied, []);
    assert.equal(pool.applied.size, 2);
    assert.match(pool.applied.get(1).checksum, /^[a-f0-9]{64}$/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PostgreSQL migration runner rejects checksum drift on an applied migration", async () => {
  const pool = makeFakePool();
  const directory = mkdtempSync(join(tmpdir(), "odysseus-pg-checksum-"));
  try {
    const path = join(directory, "0001_initial.sql");
    writeFileSync(path, "CREATE TABLE example (id TEXT PRIMARY KEY);");
    await applyPostgresMigrations(pool, { directory });
    writeFileSync(path, "CREATE TABLE example (id TEXT PRIMARY KEY, label TEXT);");
    await assert.rejects(
      applyPostgresMigrations(pool, { directory }),
      /checksum or filename drift detected/
    );
    assert.equal(pool.applied.size, 1);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PostgreSQL migration runner rolls back failed DDL and does not record it", async () => {
  const pool = makeFakePool();
  const directory = mkdtempSync(join(tmpdir(), "odysseus-pg-rollback-"));
  try {
    writeFileSync(join(directory, "0001_initial.sql"), "CREATE TABLE example (id TEXT PRIMARY KEY);");
    writeFileSync(join(directory, "0002_broken.sql"), "FAIL_MIGRATION;");
    await assert.rejects(applyPostgresMigrations(pool, { directory }), /migration failed: 0002_broken.sql/i);
    assert.equal(pool.applied.size, 1);
    assert.ok(pool.calls.some((call) => call.sql === "ROLLBACK"));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("PostgreSQL migrations support fresh installs and upgrades on a real PostgreSQL server", {
  skip: !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL is not configured; real-engine test runs in the PostgreSQL CI matrix."
}, async () => {
  const { Pool } = await import("pg");
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const schema = "odysseus_it_" + randomUUID().replaceAll("-", "");
  let pool;
  const partialDirectory = mkdtempSync(join(tmpdir(), "odysseus-pg-upgrade-"));

  try {
    const versionResult = await admin.query("SHOW server_version_num");
    assert.ok(Number(versionResult.rows[0].server_version_num) >= 160000, "PostgreSQL 16 or newer is required");

    await admin.query('CREATE SCHEMA "' + schema + '"');
    pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: "-c search_path=" + schema
    });

    for (const filename of [
      "0001_initial.sql", "0002_identity_multitenancy.sql",
      "0003_workspace_sessions.sql", "0004_invitation_lifecycle.sql"
    ]) copyFileSync(join(migrationDirectory, filename), join(partialDirectory, filename));
    const partial = await applyPostgresMigrations(pool, { directory: partialDirectory });
    assert.deepEqual(partial.applied, [
      "0001_initial.sql", "0002_identity_multitenancy.sql",
      "0003_workspace_sessions.sql", "0004_invitation_lifecycle.sql"
    ]);

    await pool.query("INSERT INTO organizations (id, name, slug) VALUES ('org-a', 'A', 'org-a')");
    await pool.query("INSERT INTO users (id, email, display_name) VALUES ('user-a', 'Person@example.com', 'Person')");
    await pool.query(
      "INSERT INTO tickets (id, organization_id, ticket_number, title, created_by) VALUES ('ticket-existing', 'org-a', 7, 'Existing', 'user-a')"
    );

    const upgraded = await applyPostgresMigrations(pool);
    assert.deepEqual(upgraded.applied, ["0005_ticket_number_counters.sql", "0006_opaque_consumption_markers.sql"]);
    assert.equal((await applyPostgresMigrations(pool)).applied.length, 0);

    const versions = await pool.query("SELECT version FROM odysseus_schema_migrations ORDER BY version");
    assert.deepEqual(versions.rows.map((row) => Number(row.version)), [1, 2, 3, 4, 5, 6]);

    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = $1",
      [schema]
    );
    const tableNames = new Set(tables.rows.map((row) => row.table_name));
    for (const name of [
      "organizations", "users", "memberships", "customers", "tickets", "ticket_events",
      "ticket_comments", "ticket_number_counters", "auth_credentials", "auth_sessions", "auth_challenges",
      "signup_intents", "organization_invitations", "custom_roles", "role_permissions",
      "auth_rate_limits", "workspace_switch_events", "invitation_audit_events",
      "odysseus_schema_migrations"
    ]) assert.ok(tableNames.has(name), "missing table " + name);

    await pool.query("INSERT INTO organizations (id, name, slug) VALUES ('org-b', 'B', 'org-b')");
    await assert.rejects(
      pool.query("INSERT INTO users (id, email, display_name) VALUES ('user-b', 'person@EXAMPLE.com', 'Duplicate')"),
      (error) => error.code === "23505"
    );
    const counter = await pool.query("SELECT next_number FROM ticket_number_counters WHERE organization_id = 'org-a'");
    assert.equal(Number(counter.rows[0].next_number), 8);
    const markerTypes = await pool.query(
      "SELECT table_name, column_name, data_type FROM information_schema.columns " +
      "WHERE table_schema = $1 AND ((table_name = 'auth_challenges' AND column_name = 'consumed_at') " +
      "OR (table_name = 'signup_intents' AND column_name = 'consumed_at') " +
      "OR (table_name = 'organization_invitations' AND column_name = 'accepted_at'))",
      [schema]
    );
    assert.equal(markerTypes.rows.length, 3);
    assert.ok(markerTypes.rows.every((row) => row.data_type === "text"));
    await pool.query("INSERT INTO customers (id, organization_id, name) VALUES ('customer-a', 'org-a', 'Customer A')");
    await pool.query(
      "INSERT INTO tickets (id, organization_id, customer_id, ticket_number, title, created_by) VALUES ('ticket-customer-a', 'org-a', 'customer-a', 8, 'Ticket A', 'user-a')"
    );
    await pool.query("UPDATE ticket_number_counters SET next_number = 9 WHERE organization_id = 'org-a'");
    await assert.rejects(
      pool.query(
        "INSERT INTO tickets (id, organization_id, customer_id, ticket_number, title, created_by) VALUES ('ticket-b', 'org-b', 'customer-a', 2, 'Cross-tenant', 'user-a')"
      ),
      (error) => error.code === "23503"
    );

    await pool.query(
      "INSERT INTO organization_invitations (id, organization_id, email, role, invited_by, token_hash, expires_at) VALUES ('invite-a', 'org-a', 'Invite@example.com', 'agent', 'user-a', 'token-a', NOW() + INTERVAL '1 day')"
    );
    await assert.rejects(
      pool.query(
        "INSERT INTO organization_invitations (id, organization_id, email, role, invited_by, token_hash, expires_at) VALUES ('invite-b', 'org-a', 'invite@EXAMPLE.com', 'agent', 'user-a', 'token-b', NOW() + INTERVAL '1 day')"
      ),
      (error) => error.code === "23505"
    );
  } finally {
    if (pool) await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await admin.end();
    rmSync(partialDirectory, { recursive: true, force: true });
  }
});
