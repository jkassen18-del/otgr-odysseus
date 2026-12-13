-- Atomic per-workspace ticket numbering.
CREATE TABLE ticket_number_counters (
  organization_id TEXT PRIMARY KEY NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  next_number INTEGER NOT NULL CHECK (next_number >= 1)
);

-- Preserve numbering for workspaces that already have tickets.
INSERT INTO ticket_number_counters (organization_id, next_number)
SELECT organization_id, MAX(ticket_number) + 1
FROM tickets
WHERE TRUE
GROUP BY organization_id
ON CONFLICT (organization_id) DO NOTHING;
