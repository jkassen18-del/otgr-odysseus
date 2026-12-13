import test from "node:test";
import assert from "node:assert/strict";
import { handleAuthRequest, resolveSessionMember } from "../src/auth.js";
import worker from "../src/index.js";

const origin = "https://odysseus.example";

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
  const response = await worker.fetch(new Request(origin + "/"), {});
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /Create your workspace/);
});
