# Ticket operations

## Current ticket workflow

The ticket workflow is implemented in the existing Worker API and served application shell.

- Ticket list: GET /api/v1/tickets
- Ticket detail: GET /api/v1/tickets/:id
- Ticket update: PATCH /api/v1/tickets/:id
- Ticket comments: POST /api/v1/tickets/:id/comments
- Workspace assignees: GET /api/v1/assignees

## Tenant and permission rules

Every ticket detail, update, comment and assignee lookup is scoped to the authenticated member's active organization. A ticket ID from another organization returns the same 404 response as a missing ticket.

Owners, administrators and agents can update tickets and add comments. Viewers are read-only. Internal comments are returned only to non-viewer roles. Assignees must have an active membership in the current organization.

## Ticket update contract

PATCH accepts only these optional fields:

- status: open, in_progress, waiting, resolved or closed
- priority: low, normal, high or urgent
- assigned_to: active workspace user ID or null to unassign
- customer_id: customer ID belonging to the active workspace or null

Unknown fields, invalid status/priority values and cross-workspace assignees/customers are rejected.

## Conversation and audit

Comments are stored with their organization and ticket IDs, author, visibility and timestamp. Internal notes are explicitly marked. Ticket updates and comments create ticket event records. Adding a comment also updates the ticket's updated_at value so the ticket list reflects recent activity.

## Current limitations

- No configurable workflow or transition rules yet.
- No ticket merge/duplicate workflow.
- No attachment upload or file storage adapter.
- No parent/child ticket relationships in the UI.
- No SLA timers or escalation automation.
- No granular custom permission policies yet; the current permission baseline uses owner, admin, agent and viewer roles.
