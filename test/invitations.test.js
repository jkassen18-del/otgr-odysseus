import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthRequest } from "../src/auth.js";
import { createOpaqueToken, hashOpaqueToken } from "../src/identity.js";

const origin = "https://odysseus.example";
const member = {
  session_id: "session-1", user_id: "owner-1", email: "owner@example.com",
  display_name: "Workspace Owner", organization_id: "org-1",
  organization_name: "Example Workspace", role: "owner", custom_role_id: null
};

function mockDb(resolver = {}) {
  return {
    prepare(sql) {
      const statement = {
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async first() { return resolver.first ? resolver.first(sql, this.args) : null; },
        async all() { return resolver.all ? resolver.all(sql, this.args) : { results: [] }; },
        async run() { return resolver.run ? resolver.run(sql, this.args) : { meta: { changes: 1 } }; }
      };
      return statement;
    },
    async batch(statements) {
      return resolver.batch ? resolver.batch(statements) : statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
}

function request(path, body, cookie) {
  return new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body)
  });
}

function sessionMemberResolver(sql) {
  return sql.includes("FROM auth_sessions s JOIN users u");
}

test("invitation creation requires an authenticated workspace owner or administrator", async () => {
  const response = await handleAuthRequest(request("/api/v1/auth/invitations", {
    email: "agent@example.com", role: "agent"
  }), { DB: mockDb() });
  assert.equal(response.status, 401);
});

test("invitation creation sends an email-bound link and records the invitation", async () => {
  const sessionToken = createOpaqueToken();
  const sessionHash = await hashOpaqueToken(sessionToken);
  const originalFetch = globalThis.fetch;
  let email;
  const writes = [];
  globalThis.fetch = async (_url, options) => {
    email = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
  };
  try {
    const db = mockDb({
      first(sql, args) {
        if (sessionMemberResolver(sql)) {
          assert.equal(args[0], sessionHash);
          return member;
        }
        return null;
      },
      run(sql, args) { writes.push({ sql, args }); return { meta: { changes: 1 } }; }
    });
    const response = await handleAuthRequest(request("/api/v1/auth/invitations", {
      email: "new-agent@example.com", role: "agent"
    }, "__Host-odysseus_session=" + sessionToken), {
      DB: db, RESEND_API_KEY: "test-key",
      AUTH_EMAIL_FROM: "Odysseus <no-reply@example.com>", APP_BASE_URL: origin
    });
    assert.equal(response.status, 201);
    assert.equal(email.to[0], "new-agent@example.com");
    assert.match(email.html, /action=invitation/);
    assert.ok(writes.some((write) => write.sql.startsWith("INSERT INTO organization_invitations")));
    assert.ok(writes.some((write) => write.sql.startsWith("INSERT INTO invitation_audit_events")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("invitation acceptance creates a verified user, membership and session", async () => {
  const token = createOpaqueToken();
  const invitationId = crypto.randomUUID();
  const tokenHash = await hashOpaqueToken(token);
  const batches = [];
  const invitation = {
    id: invitationId, organization_id: "org-2", email: "new-user@example.com",
    role: "agent", token_hash: tokenHash,
    expires_at: new Date(Date.now() + 6 * 24 * 60 * 60 * 1000).toISOString(),
    accepted_at: null, revoked_at: null, organization_name: "Second Workspace"
  };
  const db = mockDb({
    first(sql) {
      if (sql.includes("FROM organization_invitations i JOIN organizations")) return invitation;
      if (sql.startsWith("SELECT blocked_until")) return null;
      if (sql.startsWith("INSERT INTO auth_rate_limits")) return { attempt_count: 1, blocked_until: null };
      if (sql.includes("FROM users WHERE email")) return null;
      return null;
    },
    batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  });
  const response = await handleAuthRequest(request("/api/v1/auth/invitations/accept", {
    invitation_id: invitationId, token,
    display_name: "New User", password: "new-account-password-123"
  }), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).accepted, true);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  const acceptanceBatch = batches.at(-1);
  assert.equal(acceptanceBatch.length, 6);
  assert.match(acceptanceBatch[1].sql, /INSERT INTO users/);
  assert.match(acceptanceBatch[3].sql, /INSERT INTO memberships/);
  assert.match(acceptanceBatch[4].sql, /INSERT INTO auth_sessions/);
});

test("invitation revocation is scoped to the active workspace and audited", async () => {
  const sessionToken = createOpaqueToken();
  const sessionHash = await hashOpaqueToken(sessionToken);
  const invitationId = crypto.randomUUID();
  const writes = [];
  const db = mockDb({
    first(sql, args) {
      if (sessionMemberResolver(sql)) { assert.equal(args[0], sessionHash); return member; }
      if (sql.includes("SELECT id, accepted_at, revoked_at FROM organization_invitations")) {
        assert.equal(args[1], member.organization_id);
        return { id: invitationId, accepted_at: null, revoked_at: null };
      }
      return null;
    },
    run(sql, args) { writes.push({ sql, args }); return { meta: { changes: 1 } }; }
  });
  const response = await handleAuthRequest(request("/api/v1/auth/invitations/revoke", {
    invitation_id: invitationId
  }, "__Host-odysseus_session=" + sessionToken), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).revoked, true);
  assert.ok(writes.some((write) => write.sql.startsWith("UPDATE organization_invitations SET revoked_at")));
  assert.ok(writes.some((write) => write.sql.startsWith("INSERT INTO invitation_audit_events")));
});
