import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSessionCookie,
  createOpaqueToken,
  createPasswordVerifier,
  hashOpaqueToken,
  identityConstants,
  normalizeEmail,
  normalizeOrganizationSlug,
  readSessionCookie,
  sessionCookie,
  verifyPassword
} from "../src/identity.js";

test("email and organization slugs are normalized and bounded", () => {
  assert.equal(normalizeEmail("  Person@Example.COM "), "person@example.com");
  assert.equal(normalizeEmail("not-an-email"), null);
  assert.equal(normalizeOrganizationSlug("  Acme Support! "), "acme-support");
  assert.equal(normalizeOrganizationSlug("x"), null);
});

test("password verifier uses the configured PBKDF2 parameters and verifies correctly", async () => {
  const verifier = await createPasswordVerifier("correct horse battery staple");
  assert.equal(verifier.algorithm, "PBKDF2-SHA-256");
  assert.equal(verifier.iterations, identityConstants.passwordIterations);
  assert.equal(verifier.iterations >= 100000, true);
  assert.equal(await verifyPassword("correct horse battery staple", verifier), true);
  assert.equal(await verifyPassword("incorrect password", verifier), false);
  assert.equal(await verifyPassword("correct horse battery staple", { ...verifier, iterations: 1 }), false);
});

test("password creation rejects weak or oversized values", async () => {
  await assert.rejects(createPasswordVerifier("short"), /12 and 256/);
  await assert.rejects(createPasswordVerifier("x".repeat(257)), /12 and 256/);
});

test("opaque session tokens are random, bounded and stored as hashes", async () => {
  const first = createOpaqueToken();
  const second = createOpaqueToken();
  assert.notEqual(first, second);
  assert.equal(first.length >= 40, true);
  assert.notEqual(await hashOpaqueToken(first), first);
  assert.notEqual(await hashOpaqueToken(first), await hashOpaqueToken(second));
  assert.throws(() => createOpaqueToken(8), /allowed range/);
  await assert.rejects(hashOpaqueToken("tiny"), /Invalid opaque token/);
});

test("session cookies are host-only, secure and unavailable to browser JavaScript", () => {
  const cookie = sessionCookie("opaque-token");
  assert.match(cookie, /^__Host-odysseus_session=opaque-token;/);
  assert.match(cookie, /Path=\//);
  assert.match(cookie, /Secure/);
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(clearSessionCookie(), /Max-Age=0/);
});

test("session cookie parser extracts only the named cookie", () => {
  const request = new Request("https://odysseus.example/", {
    headers: { cookie: "theme=dark; __Host-odysseus_session=abc123; other=value" }
  });
  assert.equal(readSessionCookie(request), "abc123");
  assert.equal(readSessionCookie(new Request("https://odysseus.example/")), null);
});
