import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthRequest, resolveSessionMember } from "../src/auth.js";
import { createOpaqueToken, createPasswordVerifier, hashOpaqueToken } from "../src/identity.js";
import worker from "../src/index.js";

const origin = "https://odysseus.example";


function mockDb(resolver = {}) {
  return {
    prepare(sql) {
      const statement = {
        sql,
        args: [],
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

function authRequest(path, body, headers = {}) {
  return new Request(origin + path, {
    method: "POST",
    headers: { origin, "content-type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
}

test("public registration rejects invalid passwords before touching persistence", async () => {
  const response = await handleAuthRequest(authRequest("/api/v1/auth/register", {
    email: "person@example.com",
    display_name: "Person",
    organization_name: "Example",
    organization_slug: "example",
    password: "too-short"
  }), {});
  assert.equal(response.status, 400);
  assert.match((await response.json()).detail, /12 and 256/);
});

test("authentication routes require an exact origin, including when Origin is absent", async () => {
  const foreign = authRequest("/api/v1/auth/login", { email: "person@example.com", password: "not-a-password" }, { origin: "https://attacker.example" });
  assert.equal((await handleAuthRequest(foreign, {})).status, 403);
  const missing = new Request(origin + "/api/v1/auth/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: "person@example.com", password: "not-a-password" })
  });
  assert.equal((await handleAuthRequest(missing, {})).status, 403);
});

test("login validates email before database access", async () => {
  const response = await handleAuthRequest(authRequest("/api/v1/auth/login", {
    email: "not-an-email",
    password: "some-long-password"
  }), {});
  assert.equal(response.status, 400);
});

test("authentication routes reject non-JSON and malformed payloads", async () => {
  const unsupported = await handleAuthRequest(new Request(origin + "/api/v1/auth/register", {
    method: "POST", headers: { origin, "content-type": "text/plain" }, body: "email"
  }), {});
  assert.equal(unsupported.status, 415);
  const malformed = await handleAuthRequest(new Request(origin + "/api/v1/auth/register", {
    method: "POST", headers: { origin, "content-type": "application/json" }, body: "{"
  }), {});
  assert.equal(malformed.status, 400);
});

test("logout revokes server session when present and always clears the browser cookie", async () => {
  const response = await handleAuthRequest(new Request(origin + "/api/v1/auth/logout", {
    method: "POST", headers: { origin }
  }), {});
  assert.equal(response.status, 204);
  assert.match(response.headers.get("set-cookie"), /__Host-odysseus_session=;/);
  assert.match(response.headers.get("set-cookie"), /Max-Age=0/);
});

test("session resolution returns null when no session cookie exists", async () => {
  assert.equal(await resolveSessionMember(new Request(origin), {}), null);
});

test("unauthenticated browser visits receive the sign-in and registration interface", async () => {
  const response = await worker.fetch(new Request(origin + "/"), { DB: mockDb() });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /Create your workspace/);
});

test("password login issues a secure session cookie and stores only the token hash", async () => {
  const password = "correct horse battery staple";
  const verifier = await createPasswordVerifier(password);
  const stored = [];
  const db = mockDb({
    first(sql) {
      if (sql.startsWith("SELECT blocked_until")) return null;
      if (sql.startsWith("INSERT INTO auth_rate_limits")) return { attempt_count: 1, blocked_until: null };
      if (sql.includes("FROM users u JOIN auth_credentials")) return {
        user_id: "user-1", email_verified_at: "2026-12-01T00:00:00.000Z",
        password_hash: verifier.hash, password_salt: verifier.salt, password_iterations: verifier.iterations
      };
      if (sql.includes("SELECT organization_id FROM memberships")) return { organization_id: "org-1" };
      return null;
    },
    run(sql, args) { stored.push({ sql, args }); return { meta: { changes: 1 } }; }
  });
  const response = await handleAuthRequest(authRequest("/api/v1/auth/login", {
    email: "person@example.com", password
  }), { DB: db });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /__Host-odysseus_session=/);
  assert.match(response.headers.get("set-cookie"), /HttpOnly/);
  assert.match(response.headers.get("set-cookie"), /Secure/);
  assert.equal((await response.json()).authenticated, true);
  const sessionInsert = stored.find((entry) => entry.sql.startsWith("INSERT INTO auth_sessions"));
  assert.ok(sessionInsert);
  assert.equal(sessionInsert.args[2].length, 43);
  assert.notEqual(sessionInsert.args[2], response.headers.get("set-cookie").split("=")[1].split(";")[0]);
});

test("registration sends a verification link with its secret in the URL fragment", async () => {
  const originalFetch = globalThis.fetch;
  let sentEmail;
  globalThis.fetch = async (url, options) => {
    assert.equal(String(url), "https://api.resend.com/emails");
    sentEmail = JSON.parse(options.body);
    return new Response(JSON.stringify({ id: "email-test" }), { status: 200 });
  };
  try {
    const db = mockDb({
      first(sql) {
        if (sql.startsWith("SELECT blocked_until")) return null;
        if (sql.startsWith("INSERT INTO auth_rate_limits")) return { attempt_count: 1, blocked_until: null };
        return null;
      }
    });
    const response = await handleAuthRequest(authRequest("/api/v1/auth/register", {
      email: "new@example.com",
      display_name: "New User",
      organization_name: "New Org",
      organization_slug: "new-org",
      password: "correct horse battery staple"
    }), {
      DB: db,
      RESEND_API_KEY: "test-key",
      AUTH_EMAIL_FROM: "Odysseus <no-reply@example.com>",
      APP_BASE_URL: origin
    });
    assert.equal(response.status, 202);
    assert.equal(sentEmail.to[0], "new@example.com");
    assert.match(sentEmail.html, /#token=[A-Za-z0-9_-]+/);
    assert.doesNotMatch(sentEmail.html, /[?&]token=/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("session resolution returns the server-side active workspace", async () => {
  const token = createOpaqueToken();
  const tokenHash = await hashOpaqueToken(token);
  const expected = {
    session_id: "session-1", user_id: "user-1", email: "person@example.com",
    display_name: "Person", organization_id: "org-2", organization_name: "Second workspace",
    role: "agent", custom_role_id: null
  };
  const db = mockDb({
    first(sql, args) {
      assert.match(sql, /s\.active_organization_id/);
      assert.equal(args[0], tokenHash);
      return expected;
    }
  });
  const request = new Request(origin, { headers: { cookie: "__Host-odysseus_session=" + token } });
  assert.deepEqual(await resolveSessionMember(request, { DB: db }), expected);
});

test("email verification atomically establishes the first workspace session", async () => {
  const token = createOpaqueToken();
  const challengeId = crypto.randomUUID();
  const tokenHash = await hashOpaqueToken(token);
  const challenge = {
    challenge_id: challengeId,
    email: "verified@example.com",
    token_hash: tokenHash,
    expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    consumed_at: null,
    attempts: 0,
    display_name: "Verified User",
    organization_name: "Verified Org",
    organization_slug: "verified-org",
    password_hash: "hash",
    password_salt: "salt",
    password_iterations: 310000
  };
  const db = mockDb({
    first(sql) {
      if (sql.startsWith("SELECT blocked_until")) return null;
      if (sql.startsWith("INSERT INTO auth_rate_limits")) return { attempt_count: 1, blocked_until: null };
      if (sql.includes("FROM auth_challenges c JOIN signup_intents")) return challenge;
      return null;
    },
    batch(statements) {
      if (statements.length === 3) return statements.map(() => ({ meta: { changes: 0 } }));
      assert.equal(statements.length, 7);
      assert.match(statements[0].sql, /UPDATE auth_challenges SET consumed_at/);
      assert.match(statements[6].sql, /DELETE FROM auth_challenges/);
      return statements.map((_, index) => ({ meta: { changes: [1, 1, 1, 1, 1, 1, 1][index] } }));
    }
  });
  const response = await handleAuthRequest(authRequest("/api/v1/auth/verify-email", {
    challenge_id: challengeId,
    token
  }), { DB: db });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).verified, true);
  assert.match(response.headers.get("set-cookie"), /__Host-odysseus_session=/);
});
