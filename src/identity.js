const PASSWORD_ITERATIONS = 310000;
const PASSWORD_KEY_LENGTH = 256;
const SESSION_COOKIE = "__Host-odysseus_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;
const encoder = new TextEncoder();

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function normalizeEmail(value) {
  if (typeof value !== "string") return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

export function normalizeOrganizationSlug(value) {
  if (typeof value !== "string") return null;
  const slug = value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.length >= 2 && slug.length <= 80 ? slug : null;
}

export async function createPasswordVerifier(password) {
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    throw new Error("Password must be between 12 and 256 characters.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS },
    material,
    PASSWORD_KEY_LENGTH
  );
  return {
    algorithm: "PBKDF2-SHA-256",
    iterations: PASSWORD_ITERATIONS,
    salt: toBase64Url(salt),
    hash: toBase64Url(new Uint8Array(bits))
  };
}

export async function verifyPassword(password, verifier) {
  if (typeof password !== "string" || !verifier || verifier.algorithm !== "PBKDF2-SHA-256") return false;
  if (!Number.isInteger(verifier.iterations) || verifier.iterations < 100000 || verifier.iterations > 1000000) return false;
  let salt;
  let expected;
  try {
    salt = fromBase64Url(verifier.salt);
    expected = fromBase64Url(verifier.hash);
  } catch {
    return false;
  }
  if (salt.length !== 16 || expected.length !== PASSWORD_KEY_LENGTH / 8) return false;
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: verifier.iterations },
    material,
    PASSWORD_KEY_LENGTH
  );
  const actual = new Uint8Array(bits);
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ actual[index];
  return difference === 0;
}

export function createOpaqueToken(byteLength = 32) {
  if (!Number.isInteger(byteLength) || byteLength < 16 || byteLength > 64) throw new Error("Token length is outside the allowed range.");
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function hashOpaqueToken(token) {
  if (typeof token !== "string" || token.length < 20 || token.length > 256) throw new Error("Invalid opaque token.");
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return toBase64Url(new Uint8Array(digest));
}

export function readSessionCookie(request) {
  const header = request.headers.get("cookie") || "";
  for (const part of header.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    if (part.slice(0, separator).trim() === SESSION_COOKIE) return part.slice(separator + 1).trim() || null;
  }
  return null;
}

export function sessionCookie(token, maxAge = SESSION_MAX_AGE_SECONDS) {
  return SESSION_COOKIE + "=" + token + "; Path=/; Max-Age=" + maxAge + "; Secure; HttpOnly; SameSite=Lax";
}

export function clearSessionCookie() {
  return SESSION_COOKIE + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Lax";
}

export const identityConstants = Object.freeze({
  passwordIterations: PASSWORD_ITERATIONS,
  sessionMaxAgeSeconds: SESSION_MAX_AGE_SECONDS,
  sessionCookieName: SESSION_COOKIE
});
