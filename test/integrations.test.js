import test from "node:test";
import assert from "node:assert/strict";
import { INTEGRATION_CATALOG, listIntegrationCatalog, isSafeWebhookUrl, signWebhookPayload, verifyWebhookRequest } from "../src/integrations/catalog.js";

test("catalog contains every requested integration exactly once", () => {
  const entries = listIntegrationCatalog();
  const ids = entries.map((entry) => entry.id);
  assert.equal(ids.length, 55);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(entries.every((entry) => entry.availability === "catalog"));
  assert.ok(entries.every((entry) => entry.authentication === "customer_credentials_required"));
  assert.equal(INTEGRATION_CATALOG.length, entries.length);
});

test("catalog entries have descriptions and valid categories", () => {
  for (const entry of INTEGRATION_CATALOG) {
    assert.ok(entry.description.length > 10, entry.id);
    assert.match(entry.category, /^[a-z-]+$/);
  }
});

test("webhook signing and verification accept a fresh authentic payload", async () => {
  const timestamp = "1797163200";
  const body = JSON.stringify({ event: "ticket.created", ticket_id: "test-ticket" });
  const secret = "test-only-secret-with-at-least-thirty-two-characters";
  const signature = await signWebhookPayload(secret, timestamp, body);
  assert.equal(await verifyWebhookRequest({ secret, timestamp, signature, rawBody: body, now: Number(timestamp) }), true);
});

test("webhook verification rejects altered payloads, bad signatures and replayed timestamps", async () => {
  const timestamp = "1797163200";
  const body = "{\"event\":\"ticket.created\"}";
  const secret = "test-only-secret-with-at-least-thirty-two-characters";
  const signature = await signWebhookPayload(secret, timestamp, body);
  assert.equal(await verifyWebhookRequest({ secret, timestamp, signature, rawBody: body + " ", now: Number(timestamp) }), false);
  assert.equal(await verifyWebhookRequest({ secret, timestamp, signature: "sha256=" + "0".repeat(64), rawBody: body, now: Number(timestamp) }), false);
  assert.equal(await verifyWebhookRequest({ secret, timestamp, signature, rawBody: body, now: Number(timestamp) + 301 }), false);
  assert.equal(await verifyWebhookRequest({ secret, timestamp: "invalid", signature, rawBody: body, now: Number(timestamp) }), false);
});

test("webhook secret and payload limits are enforced", async () => {
  await assert.rejects(() => signWebhookPayload("short", "1797163200", "{}"));
  assert.equal(await verifyWebhookRequest({ secret: "test-only-secret-with-at-least-thirty-two-characters", timestamp: "1797163200", signature: "sha256=" + "a".repeat(64), rawBody: "x".repeat(256 * 1024 + 1), now: 1797163200 }), false);
});

test("webhook destinations require public HTTPS URLs", () => {
  for (const url of ["https://hooks.example.com/odysseus", "https://api.vendor.example/v1/events"]) assert.equal(isSafeWebhookUrl(url), true);
  for (const url of ["http://hooks.example.com", "https://localhost/hook", "https://127.0.0.1/hook", "https://10.0.0.1/hook", "https://192.168.1.4/hook", "https://[::1]/hook", "https://[fd00::1]/hook", "https://user:pass@hooks.example.com/hook", "file:///etc/passwd", "not a url"]) assert.equal(isSafeWebhookUrl(url), false, url);
});
