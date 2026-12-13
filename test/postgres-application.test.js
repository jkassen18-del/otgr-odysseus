import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { Pool } from "pg";
import worker from "../src/index.js";
import { createPostgresDatabase } from "../src/adapters/postgres-d1.js";
import { applyPostgresMigrations } from "../scripts/migrate-postgres.mjs";
import {
  createOpaqueToken, createPasswordVerifier, hashOpaqueToken
} from "../src/identity.js";

const origin = "https://odysseus.example";

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = server.address().port;
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  return port;
}

async function waitForExit(child) {
  if (child.exitCode !== null) return;
  await new Promise((resolve) => child.once("exit", resolve));
}

test("PostgreSQL supports authentication, workspace, invitation, ticket and tenant workflows", {
  skip: !process.env.TEST_DATABASE_URL && "TEST_DATABASE_URL is not configured; real application tests run in the PostgreSQL CI matrix."
}, async (t) => {
  const admin = new Pool({ connectionString: process.env.TEST_DATABASE_URL });
  const schema = "odysseus_app_" + crypto.randomUUID().replaceAll("-", "");
  let pool;
  let child;

  try {
    await admin.query('CREATE SCHEMA "' + schema + '"');
    pool = new Pool({
      connectionString: process.env.TEST_DATABASE_URL,
      options: "-c search_path=" + schema,
      max: 8
    });
    await applyPostgresMigrations(pool);

    const ownerVerifier = await createPasswordVerifier("owner-password-12345");
    const viewerVerifier = await createPasswordVerifier("viewer-password-12345");
    await pool.query(
      "INSERT INTO organizations (id, name, slug) VALUES ('org-a', 'Alpha Workspace', 'alpha'), ('org-b', 'Beta Workspace', 'beta')"
    );
    await pool.query(
      "INSERT INTO users (id, email, display_name, email_verified_at) VALUES " +
      "('owner-a', 'Owner@Example.com', 'Workspace Owner', NOW()), " +
      "('viewer-a', 'viewer@example.com', 'Workspace Viewer', NOW()), " +
      "('owner-b', 'other@example.com', 'Other Owner', NOW())"
    );
    await pool.query(
      "INSERT INTO auth_credentials (user_id, password_hash, password_salt, password_iterations) VALUES " +
      "($1, $2, $3, $4), ($5, $6, $7, $8)",
      [
        "owner-a", ownerVerifier.hash, ownerVerifier.salt, ownerVerifier.iterations,
        "viewer-a", viewerVerifier.hash, viewerVerifier.salt, viewerVerifier.iterations
      ]
    );
    await pool.query(
      "INSERT INTO memberships (id, organization_id, user_id, role, status, created_at) VALUES " +
      "('member-owner-a', 'org-a', 'owner-a', 'owner', 'active', NOW() - INTERVAL '1 hour'), " +
      "('member-owner-b', 'org-b', 'owner-a', 'agent', 'active', NOW()), " +
      "('member-viewer-a', 'org-a', 'viewer-a', 'viewer', 'active', NOW()), " +
      "('member-other-b', 'org-b', 'owner-b', 'owner', 'active', NOW())"
    );
    await pool.query(
      "INSERT INTO customers (id, organization_id, name, email) VALUES " +
      "('customer-a', 'org-a', 'Alpha Customer', 'customer@alpha.example'), " +
      "('customer-b', 'org-b', 'Beta Customer', 'customer@beta.example')"
    );
    await pool.query(
      "INSERT INTO tickets (id, organization_id, customer_id, ticket_number, title, description, priority, created_by) VALUES " +
      "('ticket-a', 'org-a', 'customer-a', 7, 'Alpha issue', 'Alpha description', 'high', 'owner-a'), " +
      "('ticket-b', 'org-b', 'customer-b', 4, 'Beta issue', 'Beta description', 'normal', 'owner-a')"
    );
    await pool.query(
      "INSERT INTO ticket_number_counters (organization_id, next_number) VALUES ('org-a', 8), ('org-b', 5)"
    );
    await pool.query(
      "INSERT INTO ticket_comments (id, organization_id, ticket_id, author_user_id, body, is_internal) VALUES " +
      "('comment-public', 'org-a', 'ticket-a', 'owner-a', 'Visible to everyone', FALSE), " +
      "('comment-internal', 'org-a', 'ticket-a', 'owner-a', 'Internal note', TRUE)"
    );

    const ownerToken = createOpaqueToken();
    const ownerTokenHash = await hashOpaqueToken(ownerToken);
    const viewerToken = createOpaqueToken();
    const viewerTokenHash = await hashOpaqueToken(viewerToken);
    const expiry = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await pool.query(
      "INSERT INTO auth_sessions (id, user_id, token_hash, active_organization_id, expires_at) VALUES " +
      "('session-owner', 'owner-a', $1, 'org-a', $2), ('session-viewer', 'viewer-a', $3, 'org-a', $2)",
      [ownerTokenHash, expiry, viewerTokenHash]
    );
    const ownerCookie = "__Host-odysseus_session=" + ownerToken;
    const viewerCookie = "__Host-odysseus_session=" + viewerToken;
    const db = createPostgresDatabase(pool);
    const env = {
      DATABASE_PROVIDER: "postgres",
      DB: db,
      APP_BASE_URL: origin,
      RESEND_API_KEY: undefined,
      AUTH_EMAIL_FROM: undefined
    };

    async function request(path, { method = "GET", body, cookie = ownerCookie } = {}) {
      const headers = {};
      if (cookie) headers.cookie = cookie;
      if (method !== "GET") {
        headers.origin = origin;
        headers["content-type"] = "application/json";
      }
      return worker.fetch(new Request(origin + path, {
        method,
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      }), env);
    }

    await t.test("case-insensitive login and rate-limit upsert work", async () => {
      const response = await request("/api/v1/auth/login", {
        method: "POST",
        body: { email: "owner@example.com", password: "owner-password-12345" },
        cookie: null
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).authenticated, true);
      assert.match(response.headers.get("set-cookie"), /HttpOnly/);
    });

    await t.test("workspace listing and switching preserve membership boundaries", async () => {
      const listed = await request("/api/v1/workspaces");
      assert.equal(listed.status, 200);
      const list = await listed.json();
      assert.deepEqual(list.data.map((workspace) => workspace.id).sort(), ["org-a", "org-b"]);

      const switched = await request("/api/v1/workspaces/active", {
        method: "POST", body: { organization_id: "org-b" }
      });
      assert.equal(switched.status, 200);
      const session = await request("/api/v1/session");
      assert.equal((await session.json()).organization.id, "org-b");

      const denied = await request("/api/v1/workspaces/active", {
        method: "POST", body: { organization_id: "org-not-member" }
      });
      assert.equal(denied.status, 404);
      await request("/api/v1/workspaces/active", {
        method: "POST", body: { organization_id: "org-a" }
      });
    });

    await t.test("ticket lists and details remain scoped to the active tenant", async () => {
      const listed = await request("/api/v1/tickets");
      assert.deepEqual((await listed.json()).data.map((ticket) => ticket.id), ["ticket-a"]);

      const foreign = await request("/api/v1/tickets/ticket-b");
      assert.equal(foreign.status, 404);
    });

    await t.test("ticket creation allocates unique sequential numbers under concurrency", async () => {
      const responses = await Promise.all(Array.from({ length: 6 }, (_, index) =>
        request("/api/v1/tickets", {
          method: "POST",
          body: { title: "Concurrent ticket " + index, priority: "normal" }
        })
      ));
      for (const response of responses) assert.equal(response.status, 201);
      const numbers = (await Promise.all(responses.map((response) => response.json())))
        .map((ticket) => ticket.ticket_number).sort((a, b) => a - b);
      assert.deepEqual(numbers, [8, 9, 10, 11, 12, 13]);
    });

    await t.test("boolean comments and viewer visibility work on PostgreSQL", async () => {
      const created = await request("/api/v1/tickets/ticket-a/comments", {
        method: "POST", body: { body: "Internal escalation", is_internal: true }
      });
      assert.equal(created.status, 201);
      assert.equal((await created.json()).is_internal, true);

      const ownerDetail = await request("/api/v1/tickets/ticket-a");
      const ownerComments = (await ownerDetail.json()).data.comments;
      assert.ok(ownerComments.some((comment) => comment.is_internal === true));

      const viewerDetail = await request("/api/v1/tickets/ticket-a", { cookie: viewerCookie });
      const viewerComments = (await viewerDetail.json()).data.comments;
      assert.ok(viewerComments.every((comment) => comment.is_internal === false));
      assert.equal(viewerComments.some((comment) => comment.body === "Internal note"), false);

      const denied = await request("/api/v1/tickets/ticket-a/comments", {
        method: "POST", body: { body: "Viewer cannot comment" }, cookie: viewerCookie
      });
      assert.equal(denied.status, 403);
    });

    await t.test("customer and reporting aggregates return numeric values", async () => {
      const customers = await request("/api/v1/customers");
      const customer = (await customers.json()).data.find((item) => item.id === "customer-a");
      assert.equal(customer.ticket_count, 1);
      assert.equal(typeof customer.ticket_count, "number");

      const report = await request("/api/v1/reports/summary");
      const summary = (await report.json()).data;
      assert.equal(summary.total, 7);
      assert.equal(typeof summary.total, "number");
      assert.equal(summary.open, 7);
    });

    await t.test("invitation listing, case-insensitive membership check, acceptance and revocation work", async () => {
      const acceptToken = createOpaqueToken();
      const acceptHash = await hashOpaqueToken(acceptToken);
      const revokeToken = createOpaqueToken();
      const revokeHash = await hashOpaqueToken(revokeToken);
      await pool.query(
        "INSERT INTO organization_invitations (id, organization_id, email, role, invited_by, token_hash, expires_at) VALUES " +
        "('11111111-1111-4111-8111-111111111111', 'org-a', 'invitee@example.com', 'agent', 'owner-a', $1, NOW() + INTERVAL '1 day'), " +
        "('22222222-2222-4222-8222-222222222222', 'org-a', 'revokee@example.com', 'viewer', 'owner-a', $2, NOW() + INTERVAL '1 day')",
        [acceptHash, revokeHash]
      );

      const listed = await request("/api/v1/auth/invitations");
      assert.equal(listed.status, 200);
      assert.equal((await listed.json()).data.length, 2);

      const existingMember = await request("/api/v1/auth/invitations", {
        method: "POST", body: { email: "OWNER@example.com", role: "agent" }
      });
      assert.equal(existingMember.status, 409);

      const revoked = await request("/api/v1/auth/invitations/revoke", {
        method: "POST", body: { invitation_id: "22222222-2222-4222-8222-222222222222" }
      });
      assert.equal(revoked.status, 200);
      const revokeRow = await pool.query("SELECT revoked_at FROM organization_invitations WHERE id = '22222222-2222-4222-8222-222222222222'");
      assert.ok(revokeRow.rows[0].revoked_at);

      const accepted = await request("/api/v1/auth/invitations/accept", {
        method: "POST",
        body: {
          invitation_id: "11111111-1111-4111-8111-111111111111",
          token: acceptToken,
          display_name: "Invited User",
          password: "invitee-password-12345"
        },
        cookie: null
      });
      assert.equal(accepted.status, 200);
      assert.equal((await accepted.json()).accepted, true);
      const acceptedCookie = accepted.headers.get("set-cookie").split(";")[0];
      const invitedSession = await request("/api/v1/session", { cookie: acceptedCookie });
      assert.equal((await invitedSession.json()).organization.id, "org-a");
    });

    await t.test("Node.js runtime starts against PostgreSQL and serves authenticated requests", async () => {
      const port = await freePort();
      const baseUrl = "http://127.0.0.1:" + port;
      const databaseUrl = new URL(process.env.TEST_DATABASE_URL);
      databaseUrl.searchParams.set("options", "-c search_path=" + schema);
      child = spawn(process.execPath, ["src/node-server.js"], {
        env: {
          ...process.env,
          DATABASE_PROVIDER: "postgres",
          DATABASE_URL: databaseUrl.toString(),
          DATABASE_SSL: "disable",
          DATABASE_POOL_MAX: "4",
          DATABASE_CONNECTION_TIMEOUT_MS: "5000",
          APP_BASE_URL: baseUrl,
          PORT: String(port)
        },
        stdio: ["ignore", "ignore", "pipe"]
      });
      let stderr = "";
      child.stderr.setEncoding("utf8");
      child.stderr.on("data", (chunk) => { stderr += chunk; });

      let health;
      for (let attempt = 0; attempt < 50; attempt += 1) {
        if (child.exitCode !== null) break;
        try {
          health = await fetch(baseUrl + "/healthz");
          if (health.ok) break;
        } catch {}
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      assert.ok(health?.ok, "Node runtime did not become healthy: " + stderr);
      const response = await fetch(baseUrl + "/api/v1/tickets", {
        headers: { cookie: ownerCookie }
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.length, 7);
    });
  } finally {
    if (child && child.exitCode === null) {
      child.kill("SIGTERM");
      await waitForExit(child);
    }
    if (pool) await pool.end();
    await admin.query('DROP SCHEMA IF EXISTS "' + schema + '" CASCADE');
    await admin.end();
  }
});
