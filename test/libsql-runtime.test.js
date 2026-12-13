import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createClient } from "@libsql/client";
import { createD1CompatibleDatabase } from "../src/adapters/libsql-d1.js";

test("portable database adapter runs the existing tenant schema and D1 query patterns", async () => {
  const client = createClient({ url: "file::memory:" });
  const db = createD1CompatibleDatabase(client);
  try {
    await client.execute("PRAGMA foreign_keys = ON");
    const files = readdirSync("migrations").filter((file) => /^\d+_[a-z0-9_-]+\.sql$/.test(file)).sort();
    for (const file of files) await client.executeMultiple(readFileSync(join("migrations", file), "utf8"));

    const organizationId = "org-portable-test";
    const userId = "user-portable-test";
    await db.batch([
      db.prepare("INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)").bind(organizationId, "Portable Org", "portable-org"),
      db.prepare("INSERT INTO users (id, email, display_name, email_verified_at) VALUES (?, ?, ?, ?)").bind(userId, "portable@example.com", "Portable User", new Date().toISOString())
    ]);
    await db.prepare("INSERT INTO memberships (id, organization_id, user_id, role, status) VALUES (?, ?, ?, ?, ?)")
      .bind("membership-portable-test", organizationId, userId, "owner", "active").run();

    const member = await db.prepare(
      "SELECT u.id AS user_id, o.id AS organization_id, m.role FROM users u " +
      "JOIN memberships m ON m.user_id = u.id JOIN organizations o ON o.id = m.organization_id " +
      "WHERE u.id = ? AND o.id = ?"
    ).bind(userId, organizationId).first();

    assert.deepEqual(member, { user_id: userId, organization_id: organizationId, role: "owner" });
  } finally {
    await db.close();
  }
});
