-- Persist the active tenant in the server-side session and audit workspace changes.
-- Additive only; existing Access-backed memberships and sessions remain compatible.
PRAGMA foreign_keys = ON;

ALTER TABLE auth_sessions ADD COLUMN active_organization_id TEXT
  REFERENCES organizations(id) ON DELETE SET NULL;

CREATE INDEX idx_auth_sessions_active_organization
  ON auth_sessions(user_id, active_organization_id, expires_at);

CREATE TABLE workspace_switch_events (
  id TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  from_organization_id TEXT REFERENCES organizations(id) ON DELETE SET NULL,
  to_organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_auth_rate_limits_updated_at ON auth_rate_limits(updated_at);
CREATE INDEX idx_signup_intents_expiry ON signup_intents(expires_at);

CREATE INDEX idx_workspace_switch_events_user_created
  ON workspace_switch_events(user_id, created_at DESC);
