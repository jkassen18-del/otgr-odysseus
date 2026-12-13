-- The application uses these fields as opaque, per-operation consumption markers
-- (ISO timestamp + UUID), not as values that are parsed as timestamps.
-- Keep their PostgreSQL type aligned with the existing SQLite TEXT columns.
ALTER TABLE auth_challenges
  ALTER COLUMN consumed_at TYPE TEXT USING consumed_at::text;

ALTER TABLE signup_intents
  ALTER COLUMN consumed_at TYPE TEXT USING consumed_at::text;

ALTER TABLE organization_invitations
  ALTER COLUMN accepted_at TYPE TEXT USING accepted_at::text;
