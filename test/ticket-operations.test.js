import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { createOpaqueToken, hashOpaqueToken } from "../src/identity.js";

const origin = "https://odysseus.example";
const ticketId = "ticket-1";

function createDb(member, handlers = {}) {
  return {
    prepare(sql) {
      const statement = {
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async first() {
          if (sql.includes("FROM auth_sessions s JOIN users u")) return member;
          return handlers.first ? handlers.first(sql, this.args) : null;
        },
        async all() { return handlers.all ? handlers.all(sql, this.args) : { results: [] }; },
        async run() { return handlers.run ? handlers.run(sql, this.args) : { meta: { changes: 1 } }; }
      };
      return statement;
    },
    async batch(statements) {
      return handlers.batch ? handlers.batch(statements) : statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
}

async function authenticatedRequest(path, method = "GET", body, role = "agent", handlers = {}) {
  const token = createOpaqueToken();
  const tokenHash = await hashOpaqueToken(token);
  const member = {
    session_id: "session-1", user_id: "user-1", email: "agent@example.com",
    display_name: "Agent One", organization_id: "org-1",
    organization_name: "Workspace One", role, custom_role_id: null
  };
  const db = createDb(member, handlers);
  const request = new Request(origin + path, {
    method,
    headers: {
      cookie: "__Host-odysseus_session=" + token,
      ...(method !== "GET" ? { origin, "content-type": "application/json" } : {})
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  });
  return { response: await worker.fetch(request, { DB: db }), db, member, tokenHash };
}

test("ticket detail returns only data belonging to the active organization", async () => {
  const ticket = {
    id: ticketId, ticket_number: 12, title: "Printer offline", description: "Floor 2",
    status: "open", priority: "high", customer_id: null, assigned_to: null,
    customer_name: null, assignee_name: null, creator_name: "Agent One"
  };
  const { response } = await authenticatedRequest("/api/v1/tickets/" + ticketId, "GET", undefined, "agent", {
    first(sql, args) {
      if (sql.includes("FROM tickets t LEFT JOIN customers")) {
        assert.equal(args[0], ticketId);
        assert.equal(args[1], "org-1");
        return ticket;
      }
      return null;
    },
    all(sql, args) {
      assert.equal(args[0], ticketId);
      assert.equal(args[1], "org-1");
      if (sql.includes("FROM ticket_comments")) return { results: [{ id: "comment-1", body: "Working on it", is_internal: 0, author_name: "Agent One" }] };
      return { results: [] };
    }
  });
  assert.equal(response.status, 200);
  const result = (await response.json()).data;
  assert.equal(result.ticket_number, 12);
  assert.equal(result.comments.length, 1);
});

test("ticket detail hides cross-tenant ticket identifiers with a 404", async () => {
  const { response } = await authenticatedRequest("/api/v1/tickets/foreign-ticket", "GET", undefined, "agent", {
    first(sql, args) {
      if (sql.includes("FROM tickets t LEFT JOIN customers")) {
        assert.equal(args[1], "org-1");
        return null;
      }
      return null;
    }
  });
  assert.equal(response.status, 404);
});

test("ticket updates validate assignees against the active workspace and write an event", async () => {
  let batch;
  const { response } = await authenticatedRequest("/api/v1/tickets/" + ticketId, "PATCH", {
    status: "in_progress", assigned_to: "user-2"
  }, "agent", {
    first(sql, args) {
      if (sql.includes("SELECT id FROM memberships")) {
        assert.deepEqual(args, ["org-1", "user-2"]);
        return { id: "membership-2" };
      }
      if (sql.includes("SELECT id FROM tickets WHERE id")) return { id: ticketId };
      return null;
    },
    batch(statements) { batch = statements; return statements.map(() => ({ meta: { changes: 1 } })); }
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).updated, true);
  assert.equal(batch.length, 2);
  assert.match(batch[0].sql, /WHERE id = \? AND organization_id = \?/);
  assert.match(batch[1].sql, /ticket.updated/);
});

test("ticket comments are tenant-scoped and internal notes are explicitly marked", async () => {
  let batch;
  const { response } = await authenticatedRequest("/api/v1/tickets/" + ticketId + "/comments", "POST", {
    body: "Escalated to infrastructure.", is_internal: true
  }, "agent", {
    first(sql, args) {
      if (sql.includes("SELECT id FROM tickets WHERE id")) {
        assert.deepEqual(args, [ticketId, "org-1"]);
        return { id: ticketId };
      }
      return null;
    },
    batch(statements) { batch = statements; return statements.map(() => ({ meta: { changes: 1 } })); }
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).is_internal, true);
  assert.equal(batch.length, 3);
  assert.match(batch[0].sql, /UPDATE tickets SET updated_at/);
  assert.match(batch[1].sql, /INSERT INTO ticket_comments/);
  assert.equal(batch[1].args[5], true);
  assert.match(batch[2].sql, /ticket.comment_added/);
});

test("workspace viewers cannot update tickets or add comments", async () => {
  const update = await authenticatedRequest("/api/v1/tickets/" + ticketId, "PATCH", { status: "closed" }, "viewer");
  assert.equal(update.response.status, 403);
  const comment = await authenticatedRequest("/api/v1/tickets/" + ticketId + "/comments", "POST", { body: "Note" }, "viewer");
  assert.equal(comment.response.status, 403);
});

test("workspace viewers receive only public ticket comments", async () => {
  let commentArgs;
  const { response } = await authenticatedRequest("/api/v1/tickets/" + ticketId, "GET", undefined, "viewer", {
    first(sql) {
      if (sql.includes("FROM tickets t LEFT JOIN customers")) return {
        id: ticketId, ticket_number: 13, title: "Public issue", description: "",
        status: "open", priority: "normal", customer_id: null, assigned_to: null
      };
      return null;
    },
    all(sql, args) {
      if (sql.includes("FROM ticket_comments")) commentArgs = args;
      return { results: [] };
    }
  });
  assert.equal(response.status, 200);
  assert.equal(commentArgs[2], false);
});

test("workspace viewers cannot enumerate assignment targets", async () => {
  const { response } = await authenticatedRequest("/api/v1/assignees", "GET", undefined, "viewer");
  assert.equal(response.status, 403);
});

test("ticket creation allocates a workspace ticket number atomically before inserting the ticket", async () => {
  let batch;
  const { response } = await authenticatedRequest("/api/v1/tickets", "POST", {
    title: "Printer offline", description: "Floor 2", priority: "high"
  }, "agent", {
    batch(statements) {
      batch = statements;
      return statements.map(() => ({ meta: { changes: 1 } }));
    },
    first(sql) {
      if (sql.includes("SELECT ticket_number FROM tickets")) return { ticket_number: 1 };
      return null;
    }
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).ticket_number, 1);
  assert.equal(batch.length, 3);
  assert.match(batch[0].sql, /INSERT INTO ticket_number_counters/);
  assert.match(batch[0].sql, /ON CONFLICT/);
  assert.match(batch[1].sql, /SELECT next_number - 1 FROM ticket_number_counters/);
  assert.match(batch[2].sql, /ticket.created/);
});
