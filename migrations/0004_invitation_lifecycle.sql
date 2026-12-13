-- Invitation lifecycle and revocation audit.
-- Additive: existing invitations remain valid and unrevoked.
ALTER TABLE organization_invitations ADD COLUMN revoked_at TEXT;

DROP INDEX idx_invitations_pending_email;
CREATE UNIQUE INDEX idx_invitations_pending_email
  ON organization_invitations(organization_id, email)
  WHERE accepted_at IS NULL AND revoked_at IS NULL;

CREATE TABLE invitation_audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  organization_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invitation_id TEXT NOT NULL REFERENCES organization_invitations(id) ON DELETE CASCADE,
  actor_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('created', 'accepted', 'revoked')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX idx_invitation_audit_org_created
  ON invitation_audit_events(organization_id, created_at DESC);
