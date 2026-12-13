import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("migrations/0002_identity_multitenancy.sql", "utf8");
const workspaceMigration = readFileSync("migrations/0003_workspace_sessions.sql", "utf8");

test("identity migration is additive and preserves existing identities", () => {
  assert.match(migration, /ALTER TABLE users ADD COLUMN email_verified_at TEXT/i);
  assert.match(migration, /ALTER TABLE memberships ADD COLUMN custom_role_id TEXT/i);
  assert.doesNotMatch(migration, /DROP TABLE|DROP DATABASE|DELETE FROM/i);
});

test("password credentials store verifiers and KDF parameters, not plaintext passwords", () => {
  assert.match(migration, /CREATE TABLE auth_credentials/i);
  assert.match(migration, /password_hash TEXT NOT NULL/i);
  assert.match(migration, /password_salt TEXT NOT NULL/i);
  assert.match(migration, /password_iterations INTEGER NOT NULL CHECK \(password_iterations >= 100000\)/i);
  assert.doesNotMatch(migration, /password TEXT NOT NULL/i);
});

test("sessions persist only token hashes and support expiry and revocation", () => {
  assert.match(migration, /token_hash TEXT NOT NULL UNIQUE/i);
  assert.match(migration, /expires_at TEXT NOT NULL/i);
  assert.match(migration, /revoked_at TEXT/i);
  assert.match(migration, /idx_auth_sessions_user_expiry/i);
});

test("email challenges are purpose-bound, expiring and attempt-limited", () => {
  assert.match(migration, /purpose IN \('verify_email', 'passwordless_login', 'password_reset'\)/i);
  assert.match(migration, /attempts INTEGER NOT NULL DEFAULT 0 CHECK \(attempts BETWEEN 0 AND 10\)/i);
  assert.match(migration, /consumed_at TEXT/i);
});

test("invitations are organization-scoped and cannot grant owner role", () => {
  assert.match(migration, /organization_id TEXT NOT NULL REFERENCES organizations\(id\)/i);
  assert.match(migration, /role IN \('admin', 'agent', 'viewer'\)/i);
  assert.match(migration, /token_hash TEXT NOT NULL UNIQUE/i);
  assert.match(migration, /accepted_at TEXT/i);
});

test("custom role permissions are constrained to their organization role", () => {
  assert.match(migration, /UNIQUE \(id, organization_id\)/i);
  assert.match(migration, /FOREIGN KEY \(role_id, organization_id\)/i);
  assert.match(migration, /REFERENCES custom_roles\(id, organization_id\)/i);
});

test("authentication rate-limit state is keyed by a hash", () => {
  assert.match(migration, /CREATE TABLE auth_rate_limits/i);
  assert.match(migration, /key_hash TEXT PRIMARY KEY NOT NULL/i);
  assert.match(migration, /blocked_until TEXT/i);
  assert.match(workspaceMigration, /idx_auth_rate_limits_updated_at/i);
  assert.match(workspaceMigration, /idx_signup_intents_expiry/i);
});

test("workspace session migration stores active organization and audits switches", () => {
  assert.match(workspaceMigration, /ALTER TABLE auth_sessions ADD COLUMN active_organization_id TEXT/i);
  assert.match(workspaceMigration, /CREATE TABLE workspace_switch_events/i);
  assert.match(workspaceMigration, /idx_auth_sessions_active_organization/i);
  assert.doesNotMatch(workspaceMigration, /DROP TABLE|DROP DATABASE|DELETE FROM/i);
});
