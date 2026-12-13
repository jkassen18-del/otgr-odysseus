import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthRequest } from "../src/auth.js";
import { createOpaqueToken, hashOpaqueToken } from "../src/identity.js";

const origin = "https://odysseus.example";

function mockDb(resolver = {}) {
  return {
    prepare(sql) {
      const statement = {
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async first() { return resolver.first ? resolver.first(sql, this.args) : null; },
        async run() { return resolver.run ? resolver.run(sql, this.args) : { meta: { changes: 1 } }; }
      };
      return statement;
    },
    async batch(statements) {
      return resolver.batch ? resolver.batch(statements) : statements.map(() => ({ meta: { changes: 1 } }));
    }
  };
}

function request(path, body) {
  return new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json" },
    body: JSON.stringify(body)
  });
}

function rateLimitResult(sql) {
  if (sql.startsWith("SELECT blocked_until")) return null;
  if (sql.startsWith("INSERT INTO auth_rate_limits")) return { attempt_count: 1, blocked_until: null };
  return undefined;
}

test("passwordless request returns the same accepted response for an unknown address", async () => {
  const db = mockDb({
    first(sql) {
      const limited = rateLimitResult(sql);
      if (limited !== undefined) return limited;
      if (sql.includes("FROM users u JOIN auth_credentials")) return null;
      return null;
    }
  });
  const response = await handleAuthRequest(request("/api/v1/auth/passwordless/request", { email: "unknown@example.com" }), { DB: db });
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), {
    accepted: true,
    message: "If this address has an eligible workspace account, a sign-in link will be sent."
  });
});

test("passwordless request sends a short-lived purpose-specific link for eligible accounts", async () => {
  const originalFetch = globalThis.fetch;
  let sent;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.resend.com/emails");
    sent = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: "email-1" }), { status: 200 });
  };
  try {
    const db = mockDb({
      first(sql) {
        const limited = rateLimitResult(sql);
        if (limited !== undefined) return limited;
        if (sql.includes("FROM users u JOIN auth_credentials")) return { user_id: "user-1" };
        return null;
      }
    });
    const response = await handleAuthRequest(request("/api/v1/auth/passwordless/request", { email: "person@example.com" }), {
      DB: db, RESEND_API_KEY: "test-key", AUTH_EMAIL_FROM: "Odysseus <no-reply@example.com>", APP_BASE_URL: origin
    });
    assert.equal(response.status, 202);
    assert.match(sent.html, /action=passwordless/);
    assert.match(sent.html, /15 minutes/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("passwordless verification consumes the challenge and creates a hashed session", async () => {
  const token = createOpaqueToken();
  const challengeId = crypto.randomUUID();
  const tokenHash = await hashOpaqueToken(token);
  const challenge = {
    challenge_id: challengeId, user_id: "user-1", email: "person@example.com",
    token_hash: tokenHash, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    consumed_at: null, attempts: 0
  };
  const batches = [];
  const db = mockDb({
    first(sql) {
      const limited = rateLimitResult(sql);
      if (limited !== undefined) return limited;
      if (sql.includes("FROM auth_challenges c JOIN users")) return challenge;
      if (sql.includes("SELECT organization_id FROM memberships")) return { organization_id: "org-1" };
      return null;
    },
    batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  });
  const response = await handleAuthRequest(request("/api/v1/auth/passwordless/verify", {
    challenge_id: challengeId, token
  }), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).authenticated, true);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.equal(batches.at(-1).length, 3);
  assert.match(batches.at(-1)[1].sql, /INSERT INTO auth_sessions/);
});

test("password reset consumes its challenge, updates the verifier and revokes sessions", async () => {
  const token = createOpaqueToken();
  const challengeId = crypto.randomUUID();
  const tokenHash = await hashOpaqueToken(token);
  const challenge = {
    challenge_id: challengeId, user_id: "user-1", email: "person@example.com",
    token_hash: tokenHash, expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString(),
    consumed_at: null, attempts: 0
  };
  const batches = [];
  const db = mockDb({
    first(sql) {
      const limited = rateLimitResult(sql);
      if (limited !== undefined) return limited;
      if (sql.includes("FROM auth_challenges c JOIN users")) return challenge;
      return null;
    },
    batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ meta: { changes: 1 } }));
    }
  });
  const response = await handleAuthRequest(request("/api/v1/auth/password-reset/verify", {
    challenge_id: challengeId, token, password: "a-new-secure-password-123"
  }), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).password_reset, true);
  const resetBatch = batches.at(-1);
  assert.equal(resetBatch.length, 4);
  assert.match(resetBatch[1].sql, /UPDATE auth_credentials SET password_hash/);
  assert.match(resetBatch[2].sql, /UPDATE auth_sessions SET revoked_at/);
});
