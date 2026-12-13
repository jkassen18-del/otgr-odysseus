import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("migrations/0004_invitation_lifecycle.sql", "utf8");

test("invitation lifecycle migration adds revocation without deleting existing invitations", () => {
  assert.match(migration, /ALTER TABLE organization_invitations ADD COLUMN revoked_at TEXT/i);
  assert.match(migration, /CREATE UNIQUE INDEX idx_invitations_pending_email/i);
  assert.match(migration, /accepted_at IS NULL AND revoked_at IS NULL/i);
  assert.match(migration, /CREATE TABLE invitation_audit_events/i);
  assert.doesNotMatch(migration, /DROP TABLE|DROP DATABASE|DELETE FROM/i);
});
