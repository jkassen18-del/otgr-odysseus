import test from "node:test";
import assert from "node:assert/strict";
import { isSameOrigin, validateCustomerPayload, validateTicketPayload } from "../src/index.js";

test("ticket validation trims title and defaults priority", () => {
  assert.deepEqual(validateTicketPayload({ title: "  Printer offline  " }), {
    value: { title: "Printer offline", description: "", priority: "normal" }
  });
});
test("ticket validation rejects missing titles", () => {
  assert.match(validateTicketPayload({ title: "  " }).error, /Title is required/);
});
test("ticket validation rejects unsupported priorities", () => {
  assert.match(validateTicketPayload({ title: "Issue", priority: "critical" }).error, /Priority/);
});
test("ticket validation enforces description size", () => {
  assert.match(validateTicketPayload({ title: "Issue", description: "x".repeat(10001) }).error, /10,000/);
});
test("same-origin guard requires an exact Origin header", () => {
  assert.equal(isSameOrigin(new Request("https://odysseus.example/api", { headers: { origin: "https://odysseus.example" } })), true);
  assert.equal(isSameOrigin(new Request("https://odysseus.example/api")), false);
});
test("same-origin guard rejects foreign origins", () => {
  assert.equal(isSameOrigin(new Request("https://odysseus.example/api", { headers: { origin: "https://attacker.example" } })), false);
});

import worker from "../src/index.js";
import { verifyAccessJwt } from "../src/index.js";

test("health endpoint is public and reveals only service status", async () => {
  const response = await worker.fetch(new Request("https://odysseus.example/healthz"), {});
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok", service: "odysseus" });
  assert.equal(response.headers.get("x-frame-options"), "DENY");
});

test("unauthenticated users receive sign-in while protected APIs fail closed", async () => {
  const noQueryDb = { prepare() { throw new Error("Unauthenticated request must not query the database"); }, batch() { throw new Error("Unauthenticated request must not write to the database"); } };
  const page = await worker.fetch(new Request("https://odysseus.example/"), { DB: noQueryDb });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Welcome back/);

  const response = await worker.fetch(new Request("https://odysseus.example/api/v1/tickets"), { DB: noQueryDb });
  assert.equal(response.status, 401);
});

test("JWT validation fails closed when Access configuration is absent", async () => {
  await assert.rejects(verifyAccessJwt("not-a-jwt", {}, 1000), /not configured/);
});

test("customer validation trims names and normalizes optional fields", () => {
  assert.deepEqual(validateCustomerPayload({ name: "  Acme Ltd  ", email: " SUPPORT@ACME.COM ", external_reference: "  AC-42 " }), {
    value: { name: "Acme Ltd", email: "support@acme.com", external_reference: "AC-42" }
  });
});
test("customer validation permits omitted optional fields", () => {
  assert.deepEqual(validateCustomerPayload({ name: "Acme Ltd" }), {
    value: { name: "Acme Ltd", email: null, external_reference: null }
  });
});
test("customer validation rejects missing names and malformed email addresses", () => {
  assert.match(validateCustomerPayload({ name: " " }).error, /Name is required/);
  assert.match(validateCustomerPayload({ name: "Acme", email: "not-an-email" }).error, /valid email/);
});
test("customer validation enforces field lengths", () => {
  assert.match(validateCustomerPayload({ name: "A".repeat(161) }).error, /160 characters/);
  assert.match(validateCustomerPayload({ name: "Acme", external_reference: "x".repeat(161) }).error, /External reference/);
});
