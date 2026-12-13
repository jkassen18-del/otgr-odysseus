import test from "node:test";
import assert from "node:assert/strict";
import { isSameOrigin, validateTicketPayload } from "../src/index.js";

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
  const page = await worker.fetch(new Request("https://odysseus.example/"), {});
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Welcome back/);

  const response = await worker.fetch(new Request("https://odysseus.example/api/v1/tickets"), {});
  assert.equal(response.status, 401);
});

test("JWT validation fails closed when Access configuration is absent", async () => {
  await assert.rejects(verifyAccessJwt("not-a-jwt", {}, 1000), /not configured/);
});
