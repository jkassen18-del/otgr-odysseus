import {
  clearSessionCookie,
  createOpaqueToken,
  createPasswordVerifier,
  hashOpaqueToken,
  normalizeEmail,
  normalizeOrganizationSlug,
  readSessionCookie,
  sessionCookie,
  verifyPassword,
  identityConstants
} from "./identity.js";

const encoder = new TextEncoder();
const CHALLENGE_TTL_MS = 24 * 60 * 60 * 1000;
const SHORT_CHALLENGE_TTL_MS = 15 * 60 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT = 5;
// Fixed non-account verifier keeps unknown-email login checks at the same PBKDF2 cost without startup work.
const DUMMY_VERIFIER = Object.freeze({
  algorithm: "PBKDF2-SHA-256",
  iterations: 310000,
  salt: "AAECAwQFBgcICQoLDA0ODw",
  hash: "drmjv_WR5eL9e2M1dUJ4rVo3SQcJuw5Fzj3zkMnIg4o"
});

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function problem(status, title, detail, headers = {}) {
  return new Response(JSON.stringify({ type: "about:blank", title, status, detail }), {
    status,
    headers: { "content-type": "application/problem+json; charset=utf-8", "cache-control": "no-store", ...headers }
  });
}

function validString(value, min, max) {
  return typeof value === "string" && value.trim().length >= min && value.trim().length <= max;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function getClientAddress(request) {
  return request.headers.get("CF-Connecting-IP") || request.headers.get("x-odysseus-client-address") || "unknown";
}

async function consumeRateLimitKey(env, key, maximum) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(key));
  const keyHash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const now = new Date();
  const existing = await env.DB.prepare("SELECT blocked_until FROM auth_rate_limits WHERE key_hash = ?").bind(keyHash).first();
  if (existing?.blocked_until && Date.parse(existing.blocked_until) > now.getTime()) return true;
  const nowIso = now.toISOString();
  const cutoffIso = new Date(now.getTime() - RATE_WINDOW_MS).toISOString();
  const blockedUntil = new Date(now.getTime() + RATE_WINDOW_MS).toISOString();
  const row = await env.DB.prepare(
    "INSERT INTO auth_rate_limits (key_hash, window_started_at, attempt_count, updated_at) VALUES (?, ?, 1, ?) " +
    "ON CONFLICT(key_hash) DO UPDATE SET " +
    "attempt_count = CASE WHEN auth_rate_limits.window_started_at < ? THEN 1 ELSE auth_rate_limits.attempt_count + 1 END, " +
    "window_started_at = CASE WHEN auth_rate_limits.window_started_at < ? THEN excluded.window_started_at ELSE auth_rate_limits.window_started_at END, " +
    "blocked_until = CASE WHEN auth_rate_limits.window_started_at < ? THEN NULL " +
    "WHEN auth_rate_limits.attempt_count + 1 >= ? THEN ? ELSE auth_rate_limits.blocked_until END, " +
    "updated_at = excluded.updated_at RETURNING attempt_count, blocked_until"
  ).bind(keyHash, nowIso, nowIso, cutoffIso, cutoffIso, cutoffIso, maximum, blockedUntil).first();
  return Boolean(row?.blocked_until && Date.parse(row.blocked_until) > now.getTime());
}

async function consumeRateLimit(env, purpose, email, request, maximum = RATE_LIMIT) {
  const accountKey = "odysseus-rate:" + purpose + ":account:" + email;
  const sourceKey = "odysseus-rate:" + purpose + ":source:" + getClientAddress(request);
  const accountBlocked = await consumeRateLimitKey(env, accountKey, maximum);
  const sourceBlocked = await consumeRateLimitKey(env, sourceKey, Math.max(maximum * 5, 20));
  const retentionCutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_rate_limits WHERE updated_at < ?").bind(retentionCutoff),
    env.DB.prepare("DELETE FROM signup_intents WHERE expires_at <= ?").bind(nowIso),
    env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?").bind(nowIso)
  ]);
  return accountBlocked || sourceBlocked;
}

function constantTimeStringEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function sendAuthEmail(env, request, { email, subject, heading, message, actionLabel, challengeId, token, action = "verify", expiresInText = "24 hours" }) {
  if (!env.RESEND_API_KEY || !env.AUTH_EMAIL_FROM || !env.APP_BASE_URL) {
    throw new Error("Transactional email is not configured.");
  }
  const base = new URL(env.APP_BASE_URL);
  const requestUrl = new URL(request.url);
  if (base.origin !== requestUrl.origin || (base.protocol !== "https:" && base.hostname !== "localhost")) {
    throw new Error("The configured application origin is invalid.");
  }
  const link = new URL("/", base);
  link.searchParams.set("verify", "1");
  link.searchParams.set("challenge", challengeId);
  link.searchParams.set("action", action);
  link.hash = "token=" + encodeURIComponent(token);
  const safeHeading = escapeHtml(heading);
  const safeMessage = escapeHtml(message);
  const safeAction = escapeHtml(actionLabel);
  const html = "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"></head>" +
    "<body style=\"margin:0;background:#09090a;color:#f4f4f5;font-family:Arial,sans-serif\">" +
    "<main style=\"max-width:520px;margin:32px auto;padding:28px;background:#111113;border:1px solid #252529;border-radius:8px\">" +
    "<p style=\"font-size:12px;color:#a1a1aa\">ODYSSEUS · OFF THE GROUND RUNNING</p>" +
    "<h1 style=\"font-size:22px\">" + safeHeading + "</h1><p style=\"font-size:15px;line-height:1.6;color:#c4c4cc\">" + safeMessage + "</p>" +
    "<p style=\"margin:28px 0\"><a href=\"" + escapeHtml(link.toString()) + "\" style=\"display:inline-block;padding:13px 20px;background:#ededf0;color:#101014;text-decoration:none;border-radius:6px;font-weight:600\">" + safeAction + "</a></p>" +
    "<p style=\"font-size:12px;color:#a1a1aa\">This link expires in " + escapeHtml(expiresInText) + ". If you did not request this, you can ignore this email.</p>" +
    "</main></body></html>";
  const text = heading + "\n\n" + message + "\n\n" + actionLabel + ": " + link.toString() +
    "\n\nThis link expires in " + expiresInText + ". If you did not request this, you can ignore this email." ;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" },
    body: JSON.stringify({ from: env.AUTH_EMAIL_FROM, to: [email], subject, html, text }),
    signal: AbortSignal.timeout(8000)
  });
  if (!response.ok) throw new Error("Transactional email delivery failed.");
}

async function createSession(env, userId, organizationId) {
  const token = createOpaqueToken();
  const tokenHash = await hashOpaqueToken(token);
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + identityConstants.sessionMaxAgeSeconds * 1000).toISOString();
  await env.DB.prepare(
    "INSERT INTO auth_sessions (id, user_id, token_hash, active_organization_id, expires_at) VALUES (?, ?, ?, ?, ?)"
  ).bind(sessionId, userId, tokenHash, organizationId, expiresAt).run();
  return { token, cookie: sessionCookie(token) };
}

export async function resolveSessionMember(request, env) {
  const token = readSessionCookie(request);
  if (!token) return null;
  let tokenHash;
  try { tokenHash = await hashOpaqueToken(token); } catch { return null; }
  return env.DB.prepare(
    "SELECT s.id AS session_id, u.id AS user_id, u.email, u.display_name, o.id AS organization_id, " +
    "o.name AS organization_name, m.role, m.custom_role_id " +
    "FROM auth_sessions s JOIN users u ON u.id = s.user_id " +
    "JOIN memberships m ON m.user_id = u.id AND m.status = 'active' " +
    "JOIN organizations o ON o.id = m.organization_id " +
    "WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > ? " +
    "AND (s.active_organization_id IS NULL OR s.active_organization_id = m.organization_id) " +
    "ORDER BY m.created_at ASC LIMIT 1"
  ).bind(tokenHash, new Date().toISOString()).first();
}

export async function handleAuthRequest(request, env) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/v1/auth/")) return null;

  const invitationListRequest = url.pathname === "/api/v1/auth/invitations" && request.method === "GET";
  if (request.method !== "POST" && !invitationListRequest) {
    return problem(405, "Method not allowed", "Use POST for this authentication action.", { allow: "POST" });
  }
  if (request.method === "POST" && !url.pathname.endsWith("/logout") && !request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return problem(415, "Unsupported media type", "Send authentication data as application/json.");
  }
  if (request.method === "POST" && request.headers.get("Origin") !== url.origin) {
    return problem(403, "Cross-origin request blocked", "Authentication requests must include the exact Odysseus origin.");
  }
  if (invitationListRequest) {
    const member = await resolveSessionMember(request, env);
    if (!member) return problem(401, "Unauthenticated", "Sign in before managing workspace invitations.");
    if (!["owner", "admin"].includes(member.role)) return problem(403, "Insufficient permissions", "Only workspace owners and administrators can view invitations.");
    const invitations = await env.DB.prepare(
      "SELECT id, email, role, created_at, expires_at, accepted_at, revoked_at " +
      "FROM organization_invitations WHERE organization_id = ? ORDER BY created_at DESC LIMIT 200"
    ).bind(member.organization_id).all();
    return json({ data: invitations.results || [] });
  }

  if (url.pathname === "/api/v1/auth/logout") {
    const token = readSessionCookie(request);
    if (token) {
      try {
        const tokenHash = await hashOpaqueToken(token);
        await env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL")
          .bind(new Date().toISOString(), tokenHash).run();
      } catch { /* Clear the browser cookie even if the session is already invalid. */ }
    }
    return new Response(null, { status: 204, headers: { "cache-control": "no-store", "set-cookie": clearSessionCookie() } });
  }

  const length = Number(request.headers.get("content-length") || 0);
  if (length > 16 * 1024) return problem(413, "Payload too large", "Authentication payloads are limited to 16 KB.");
  const raw = await request.text();
  if (encoder.encode(raw).byteLength > 16 * 1024) return problem(413, "Payload too large", "Authentication payloads are limited to 16 KB.");
  let body;
  try { body = JSON.parse(raw); } catch { return problem(400, "Invalid JSON", "The request body must contain valid JSON."); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return problem(400, "Invalid request", "A JSON object is required.");

  if (url.pathname === "/api/v1/auth/register") {
    const email = normalizeEmail(body.email);
    const slug = normalizeOrganizationSlug(body.organization_slug || body.organization_name);
    if (!email || !validString(body.display_name, 1, 160) || !validString(body.organization_name, 1, 160) || !slug) {
      return problem(400, "Invalid registration", "Provide a valid email, name, organization name and organization slug.");
    }
    if (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 256) {
      return problem(400, "Invalid password", "Password must be between 12 and 256 characters.");
    }
    if (await consumeRateLimit(env, "register", email, request, 3)) {
      return problem(429, "Too many attempts", "Wait before trying to register again.", { "retry-after": "900" });
    }
    const existingUser = await env.DB.prepare("SELECT id FROM users WHERE email = ? COLLATE NOCASE").bind(email).first();
    if (existingUser) return json({ accepted: true, message: "If this address can be registered, a verification email will be sent." }, 202);
    const existingOrganization = await env.DB.prepare("SELECT id FROM organizations WHERE slug = ? COLLATE NOCASE").bind(slug).first();
    if (existingOrganization) return problem(409, "Organization unavailable", "Choose a different organization name or slug.");
    const pendingSlug = await env.DB.prepare("SELECT id FROM signup_intents WHERE organization_slug = ? COLLATE NOCASE AND email <> ? COLLATE NOCASE AND consumed_at IS NULL AND expires_at > ? LIMIT 1")
      .bind(slug, email, new Date().toISOString()).first();
    if (pendingSlug) return problem(409, "Organization unavailable", "A registration is already using this workspace address. Choose another slug or retry later.");

    const verifier = await createPasswordVerifier(body.password);
    const challengeId = crypto.randomUUID();
    const intentId = crypto.randomUUID();
    const token = createOpaqueToken();
    const tokenHash = await hashOpaqueToken(token);
    const now = new Date();
    const nowIso = now.toISOString();
    const expiresAt = new Date(now.getTime() + CHALLENGE_TTL_MS).toISOString();
    try {
      await env.DB.batch([
      env.DB.prepare("DELETE FROM signup_intents WHERE expires_at <= ?").bind(nowIso),
      env.DB.prepare("DELETE FROM auth_challenges WHERE expires_at <= ?").bind(nowIso),
      env.DB.prepare("DELETE FROM signup_intents WHERE email = ? COLLATE NOCASE AND consumed_at IS NULL").bind(email),
      env.DB.prepare("DELETE FROM auth_challenges WHERE email = ? COLLATE NOCASE AND purpose = 'verify_email' AND consumed_at IS NULL").bind(email),
      env.DB.prepare("INSERT INTO auth_challenges (id, email, purpose, token_hash, expires_at) VALUES (?, ?, 'verify_email', ?, ?)").bind(challengeId, email, tokenHash, expiresAt),
      env.DB.prepare("INSERT INTO signup_intents (id, email, display_name, organization_name, organization_slug, password_hash, password_salt, password_iterations, challenge_id, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").bind(intentId, email, body.display_name.trim(), body.organization_name.trim(), slug, verifier.hash, verifier.salt, verifier.iterations, challengeId, expiresAt)
      ]);
    } catch {
      return problem(503, "Registration unavailable", "Odysseus could not start registration. Retry shortly.");
    }
    try {
      await sendAuthEmail(env, request, {
        email,
        subject: "Verify your email for Odysseus",
        heading: "Verify your email address",
        message: "Confirm your email address to finish creating " + body.organization_name.trim() + ".",
        actionLabel: "Verify email",
        challengeId,
        token
      });
    } catch {
      await env.DB.prepare("DELETE FROM auth_challenges WHERE id = ?").bind(challengeId).run();
      return problem(503, "Email unavailable", "Odysseus could not send the verification email. Check the email configuration and try again.");
    }
    return json({ accepted: true, message: "If this address can be registered, a verification email will be sent." }, 202);
  }

  if (url.pathname === "/api/v1/auth/verify-email") {
    if (!validString(body.challenge_id, 36, 36) || !validString(body.token, 20, 256)) {
      return problem(400, "Invalid verification link", "The verification link is incomplete or invalid.");
    }
    const challenge = await env.DB.prepare(
      "SELECT c.id AS challenge_id, c.email, c.token_hash, c.expires_at, c.consumed_at, c.attempts, " +
      "s.display_name, s.organization_name, s.organization_slug, s.password_hash, s.password_salt, s.password_iterations " +
      "FROM auth_challenges c JOIN signup_intents s ON s.challenge_id = c.id " +
      "WHERE c.id = ? AND c.purpose = 'verify_email' LIMIT 1"
    ).bind(body.challenge_id).first();
    if (!challenge || challenge.consumed_at || challenge.attempts >= 10 || Date.parse(challenge.expires_at) <= Date.now()) {
      return problem(400, "Verification expired", "This verification link is invalid or has expired. Register again to request a new link.");
    }
    if (await consumeRateLimit(env, "verify-email", challenge.email, request, 10)) {
      return problem(429, "Too many attempts", "Wait before trying to verify this email again.", { "retry-after": "900" });
    }
    const suppliedHash = await hashOpaqueToken(body.token);
    if (!constantTimeStringEqual(suppliedHash, challenge.token_hash)) {
      await env.DB.prepare("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ? AND consumed_at IS NULL AND attempts < 10")
        .bind(challenge.challenge_id).run();
      return problem(400, "Verification failed", "This verification link is invalid or has expired.");
    }

    const marker = new Date().toISOString() + ":" + crypto.randomUUID();
    const userId = crypto.randomUUID();
    const organizationId = crypto.randomUUID();
    const membershipId = crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const sessionToken = createOpaqueToken();
    const sessionHash = await hashOpaqueToken(sessionToken);
    const expiresAt = new Date(Date.now() + identityConstants.sessionMaxAgeSeconds * 1000).toISOString();
    let results;
    try {
      results = await env.DB.batch([
      env.DB.prepare("UPDATE auth_challenges SET consumed_at = ? WHERE id = ? AND token_hash = ? AND consumed_at IS NULL AND attempts < 10 AND expires_at > ?")
        .bind(marker, challenge.challenge_id, suppliedHash, new Date().toISOString()),
      env.DB.prepare("INSERT INTO users (id, email, display_name, email_verified_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(userId, challenge.email, challenge.display_name, new Date().toISOString(), challenge.challenge_id, marker),
      env.DB.prepare("INSERT INTO organizations (id, name, slug) SELECT ?, ?, ? WHERE EXISTS (SELECT 1 FROM users WHERE id = ?) AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(organizationId, challenge.organization_name, challenge.organization_slug, userId, challenge.challenge_id, marker),
      env.DB.prepare("INSERT INTO memberships (id, organization_id, user_id, role, status) SELECT ?, ?, ?, 'owner', 'active' WHERE EXISTS (SELECT 1 FROM organizations WHERE id = ?) AND EXISTS (SELECT 1 FROM users WHERE id = ?) AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(membershipId, organizationId, userId, organizationId, userId, challenge.challenge_id, marker),
      env.DB.prepare("INSERT INTO auth_credentials (user_id, password_hash, password_salt, password_iterations) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM memberships WHERE id = ?) AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(userId, challenge.password_hash, challenge.password_salt, challenge.password_iterations, membershipId, challenge.challenge_id, marker),
      env.DB.prepare("INSERT INTO auth_sessions (id, user_id, token_hash, active_organization_id, expires_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_credentials WHERE user_id = ?) AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(sessionId, userId, sessionHash, organizationId, expiresAt, userId, challenge.challenge_id, marker),
      env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? AND consumed_at = ?")
        .bind(challenge.challenge_id, marker)
      ]);
    } catch {
      return problem(503, "Verification unavailable", "Odysseus could not complete verification. Retry shortly.");
    }
    if (!results?.[1]?.meta?.changes || !results?.[5]?.meta?.changes || !results?.[6]?.meta?.changes) {
      return problem(400, "Verification failed", "This verification link has already been used or is no longer valid.");
    }
    return json({ verified: true }, 200, { "set-cookie": sessionCookie(sessionToken) });
  }

  if (url.pathname === "/api/v1/auth/login") {
    const email = normalizeEmail(body.email);
    if (!email || typeof body.password !== "string" || body.password.length > 256) {
      return problem(400, "Invalid credentials", "Enter a valid email address and password.");
    }
    if (await consumeRateLimit(env, "login", email, request)) {
      return problem(429, "Too many attempts", "Wait before trying to sign in again.", { "retry-after": "900" });
    }
    const account = await env.DB.prepare(
      "SELECT u.id AS user_id, u.email_verified_at, c.password_hash, c.password_salt, c.password_iterations " +
      "FROM users u JOIN auth_credentials c ON c.user_id = u.id WHERE u.email = ? COLLATE NOCASE LIMIT 1"
    ).bind(email).first();
    const verifier = account ? {
      algorithm: "PBKDF2-SHA-256",
      iterations: account.password_iterations,
      salt: account.password_salt,
      hash: account.password_hash
    } : DUMMY_VERIFIER;
    const passwordMatches = await verifyPassword(body.password, verifier);
    if (!account || !account.email_verified_at || !passwordMatches) {
      return problem(401, "Invalid credentials", "The email address or password is incorrect.");
    }
    const membership = await env.DB.prepare(
      "SELECT organization_id FROM memberships WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1"
    ).bind(account.user_id).first();
    if (!membership) return problem(403, "Workspace access required", "This account has no active workspace membership.");
    const session = await createSession(env, account.user_id, membership.organization_id);
    return json({ authenticated: true }, 200, { "set-cookie": session.cookie });
  }


  if (url.pathname === "/api/v1/auth/passwordless/request") {
    const email = normalizeEmail(body.email);
    if (!email) return problem(400, "Invalid email", "Enter a valid email address.");
    if (await consumeRateLimit(env, "passwordless-request", email, request, 3)) {
      return problem(429, "Too many attempts", "Wait before requesting another sign-in link.", { "retry-after": "900" });
    }
    const account = await env.DB.prepare(
      "SELECT u.id AS user_id FROM users u JOIN auth_credentials c ON c.user_id = u.id " +
      "JOIN memberships m ON m.user_id = u.id AND m.status = 'active' " +
      "WHERE u.email = ? COLLATE NOCASE AND u.email_verified_at IS NOT NULL LIMIT 1"
    ).bind(email).first();
    if (account) {
      const challengeId = crypto.randomUUID();
      const token = createOpaqueToken();
      const tokenHash = await hashOpaqueToken(token);
      const expiresAt = new Date(Date.now() + SHORT_CHALLENGE_TTL_MS).toISOString();
      await env.DB.prepare(
        "INSERT INTO auth_challenges (id, user_id, email, purpose, token_hash, expires_at) VALUES (?, ?, ?, 'passwordless_login', ?, ?)"
      ).bind(challengeId, account.user_id, email, tokenHash, expiresAt).run();
      try {
        await sendAuthEmail(env, request, {
          email,
          subject: "Your Odysseus sign-in link",
          heading: "Sign in to Odysseus",
          message: "Use this one-time link to securely sign in to your workspace.",
          actionLabel: "Sign in",
          challengeId,
          token,
          action: "passwordless",
          expiresInText: "15 minutes"
        });
      } catch {
        await env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? AND consumed_at IS NULL").bind(challengeId).run();
      }
    }
    return json({ accepted: true, message: "If this address has an eligible workspace account, a sign-in link will be sent." }, 202);
  }

  if (url.pathname === "/api/v1/auth/passwordless/verify") {
    if (!validString(body.challenge_id, 36, 36) || !validString(body.token, 20, 256)) {
      return problem(400, "Invalid sign-in link", "The sign-in link is incomplete or invalid.");
    }
    const challenge = await env.DB.prepare(
      "SELECT c.id AS challenge_id, c.user_id, c.email, c.token_hash, c.expires_at, c.consumed_at, c.attempts " +
      "FROM auth_challenges c JOIN users u ON u.id = c.user_id " +
      "WHERE c.id = ? AND c.purpose = 'passwordless_login' AND u.email_verified_at IS NOT NULL LIMIT 1"
    ).bind(body.challenge_id).first();
    if (!challenge || challenge.consumed_at || challenge.attempts >= 10 || Date.parse(challenge.expires_at) <= Date.now()) {
      return problem(400, "Sign-in link expired", "This sign-in link is invalid or has expired. Request another link.");
    }
    if (await consumeRateLimit(env, "passwordless-verify", challenge.email, request, 10)) {
      return problem(429, "Too many attempts", "Wait before trying this sign-in link again.", { "retry-after": "900" });
    }
    const suppliedHash = await hashOpaqueToken(body.token);
    if (!constantTimeStringEqual(suppliedHash, challenge.token_hash)) {
      await env.DB.prepare("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ? AND consumed_at IS NULL AND attempts < 10")
        .bind(challenge.challenge_id).run();
      return problem(400, "Sign-in failed", "This sign-in link is invalid or has expired.");
    }
    const membership = await env.DB.prepare(
      "SELECT organization_id FROM memberships WHERE user_id = ? AND status = 'active' ORDER BY created_at ASC LIMIT 1"
    ).bind(challenge.user_id).first();
    if (!membership) return problem(400, "Sign-in unavailable", "This account no longer has an active workspace.");
    const marker = new Date().toISOString() + ":" + crypto.randomUUID();
    const sessionId = crypto.randomUUID();
    const sessionToken = createOpaqueToken();
    const sessionHash = await hashOpaqueToken(sessionToken);
    const expiresAt = new Date(Date.now() + identityConstants.sessionMaxAgeSeconds * 1000).toISOString();
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE auth_challenges SET consumed_at = ? WHERE id = ? AND token_hash = ? AND consumed_at IS NULL AND attempts < 10 AND expires_at > ?")
        .bind(marker, challenge.challenge_id, suppliedHash, new Date().toISOString()),
      env.DB.prepare("INSERT INTO auth_sessions (id, user_id, token_hash, active_organization_id, expires_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(sessionId, challenge.user_id, sessionHash, membership.organization_id, expiresAt, challenge.challenge_id, marker),
      env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? AND consumed_at = ?").bind(challenge.challenge_id, marker)
    ]);
    if (!results?.[0]?.meta?.changes || !results?.[1]?.meta?.changes) {
      return problem(400, "Sign-in failed", "This sign-in link has already been used or is no longer valid.");
    }
    return json({ authenticated: true }, 200, { "set-cookie": sessionCookie(sessionToken) });
  }

  if (url.pathname === "/api/v1/auth/password-reset/request") {
    const email = normalizeEmail(body.email);
    if (!email) return problem(400, "Invalid email", "Enter a valid email address.");
    if (await consumeRateLimit(env, "password-reset-request", email, request, 3)) {
      return problem(429, "Too many attempts", "Wait before requesting another reset link.", { "retry-after": "900" });
    }
    const account = await env.DB.prepare(
      "SELECT u.id AS user_id FROM users u JOIN auth_credentials c ON c.user_id = u.id " +
      "WHERE u.email = ? COLLATE NOCASE AND u.email_verified_at IS NOT NULL LIMIT 1"
    ).bind(email).first();
    if (account) {
      const challengeId = crypto.randomUUID();
      const token = createOpaqueToken();
      const tokenHash = await hashOpaqueToken(token);
      const expiresAt = new Date(Date.now() + SHORT_CHALLENGE_TTL_MS).toISOString();
      await env.DB.prepare(
        "INSERT INTO auth_challenges (id, user_id, email, purpose, token_hash, expires_at) VALUES (?, ?, ?, 'password_reset', ?, ?)"
      ).bind(challengeId, account.user_id, email, tokenHash, expiresAt).run();
      try {
        await sendAuthEmail(env, request, {
          email,
          subject: "Reset your Odysseus password",
          heading: "Reset your password",
          message: "Use this one-time link to choose a new password for your Odysseus account.",
          actionLabel: "Reset password",
          challengeId,
          token,
          action: "password_reset",
          expiresInText: "15 minutes"
        });
      } catch {
        await env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? AND consumed_at IS NULL").bind(challengeId).run();
      }
    }
    return json({ accepted: true, message: "If this address has an eligible account, a password reset link will be sent." }, 202);
  }

  if (url.pathname === "/api/v1/auth/password-reset/verify") {
    const email = normalizeEmail(body.email);
    if (!validString(body.challenge_id, 36, 36) || !validString(body.token, 20, 256) ||
        typeof body.password !== "string" || body.password.length < 12 || body.password.length > 256) {
      return problem(400, "Invalid password reset", "The reset link or new password is invalid. Passwords must be 12 to 256 characters.");
    }
    const challenge = await env.DB.prepare(
      "SELECT c.id AS challenge_id, c.user_id, c.email, c.token_hash, c.expires_at, c.consumed_at, c.attempts " +
      "FROM auth_challenges c JOIN users u ON u.id = c.user_id " +
      "WHERE c.id = ? AND c.purpose = 'password_reset' AND u.email_verified_at IS NOT NULL LIMIT 1"
    ).bind(body.challenge_id).first();
    if (!challenge || challenge.consumed_at || challenge.attempts >= 10 || Date.parse(challenge.expires_at) <= Date.now() ||
        (email && email !== challenge.email)) {
      return problem(400, "Password reset expired", "This password reset link is invalid or has expired. Request another link.");
    }
    if (await consumeRateLimit(env, "password-reset-verify", challenge.email, request, 10)) {
      return problem(429, "Too many attempts", "Wait before trying this password reset again.", { "retry-after": "900" });
    }
    const suppliedHash = await hashOpaqueToken(body.token);
    if (!constantTimeStringEqual(suppliedHash, challenge.token_hash)) {
      await env.DB.prepare("UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ? AND consumed_at IS NULL AND attempts < 10")
        .bind(challenge.challenge_id).run();
      return problem(400, "Password reset failed", "This password reset link is invalid or has expired.");
    }
    const verifier = await createPasswordVerifier(body.password);
    const marker = new Date().toISOString() + ":" + crypto.randomUUID();
    const now = new Date().toISOString();
    const results = await env.DB.batch([
      env.DB.prepare("UPDATE auth_challenges SET consumed_at = ? WHERE id = ? AND token_hash = ? AND consumed_at IS NULL AND attempts < 10 AND expires_at > ?")
        .bind(marker, challenge.challenge_id, suppliedHash, now),
      env.DB.prepare("UPDATE auth_credentials SET password_hash = ?, password_salt = ?, password_iterations = ?, password_updated_at = ? WHERE user_id = ? AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(verifier.hash, verifier.salt, verifier.iterations, now, challenge.user_id, challenge.challenge_id, marker),
      env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM auth_challenges WHERE id = ? AND consumed_at = ?)")
        .bind(now, challenge.user_id, challenge.challenge_id, marker),
      env.DB.prepare("DELETE FROM auth_challenges WHERE id = ? AND consumed_at = ?").bind(challenge.challenge_id, marker)
    ]);
    if (!results?.[0]?.meta?.changes || !results?.[1]?.meta?.changes) {
      return problem(400, "Password reset failed", "This password reset link has already been used or is no longer valid.");
    }
    return json({ password_reset: true, message: "Password updated. Sign in with your new password." });
  }


  if (url.pathname === "/api/v1/auth/invitations") {
    const member = await resolveSessionMember(request, env);
    if (!member) return problem(401, "Unauthenticated", "Sign in before managing workspace invitations.");
    if (!["owner", "admin"].includes(member.role)) return problem(403, "Insufficient permissions", "Only workspace owners and administrators can invite members.");
    const email = normalizeEmail(body.email);
    const role = body.role;
    if (!email || !["admin", "agent", "viewer"].includes(role)) {
      return problem(400, "Invalid invitation", "Provide a valid email address and a permitted workspace role.");
    }
    const existingMembership = await env.DB.prepare(
      "SELECT m.id FROM memberships m JOIN users u ON u.id = m.user_id " +
      "WHERE m.organization_id = ? AND u.email = ? COLLATE NOCASE AND m.status = 'active' LIMIT 1"
    ).bind(member.organization_id, email).first();
    if (existingMembership) return problem(409, "Already a member", "This person already has an active workspace membership.");

    const invitationId = crypto.randomUUID();
    const token = createOpaqueToken();
    const tokenHash = await hashOpaqueToken(token);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await env.DB.prepare(
        "INSERT INTO organization_invitations (id, organization_id, email, role, invited_by, token_hash, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(invitationId, member.organization_id, email, role, member.user_id, tokenHash, expiresAt).run();
    } catch (error) {
      if (String(error?.message || "").includes("UNIQUE")) return problem(409, "Invitation already exists", "A pending invitation already exists for this email address.");
      throw error;
    }
    try {
      await sendAuthEmail(env, request, {
        email,
        subject: "You're invited to " + member.organization_name + " on Odysseus",
        heading: "Join " + member.organization_name,
        message: "You have been invited to join this Odysseus workspace as a " + role + ".",
        actionLabel: "Accept invitation",
        challengeId: invitationId,
        token,
        action: "invitation",
        expiresInText: "7 days"
      });
    } catch {
      await env.DB.prepare("DELETE FROM organization_invitations WHERE id = ? AND accepted_at IS NULL").bind(invitationId).run();
      return problem(503, "Invitation email unavailable", "Odysseus could not send the invitation. Check email configuration and retry.");
    }
    await env.DB.prepare(
      "INSERT INTO invitation_audit_events (id, organization_id, invitation_id, actor_user_id, event_type) VALUES (?, ?, ?, ?, 'created')"
    ).bind(crypto.randomUUID(), member.organization_id, invitationId, member.user_id).run();
    return json({ id: invitationId, email, role, expires_at: expiresAt }, 201);
  }

  if (url.pathname === "/api/v1/auth/invitations/revoke") {
    const member = await resolveSessionMember(request, env);
    if (!member) return problem(401, "Unauthenticated", "Sign in before managing workspace invitations.");
    if (!["owner", "admin"].includes(member.role)) return problem(403, "Insufficient permissions", "Only workspace owners and administrators can revoke invitations.");
    if (!validString(body.invitation_id, 36, 36)) return problem(400, "Invalid invitation", "Provide a valid invitation identifier.");
    const invitation = await env.DB.prepare(
      "SELECT id, accepted_at, revoked_at FROM organization_invitations WHERE id = ? AND organization_id = ? LIMIT 1"
    ).bind(body.invitation_id, member.organization_id).first();
    if (!invitation) return problem(404, "Invitation not found", "This invitation does not exist in the active workspace.");
    if (invitation.accepted_at) return problem(409, "Invitation already accepted", "An accepted invitation cannot be revoked.");
    if (invitation.revoked_at) return problem(409, "Invitation already revoked", "This invitation has already been revoked.");
    const now = new Date().toISOString();
    const result = await env.DB.prepare(
      "UPDATE organization_invitations SET revoked_at = ? WHERE id = ? AND organization_id = ? AND accepted_at IS NULL AND revoked_at IS NULL"
    ).bind(now, body.invitation_id, member.organization_id).run();
    if (!result.meta?.changes) return problem(409, "Invitation changed", "Refresh the invitation list and try again.");
    await env.DB.prepare(
      "INSERT INTO invitation_audit_events (id, organization_id, invitation_id, actor_user_id, event_type, created_at) VALUES (?, ?, ?, ?, 'revoked', ?)"
    ).bind(crypto.randomUUID(), member.organization_id, body.invitation_id, member.user_id, now).run();
    return json({ revoked: true, invitation_id: body.invitation_id });
  }

  if (url.pathname === "/api/v1/auth/invitations/accept") {
    if (!validString(body.invitation_id, 36, 36) || !validString(body.token, 20, 256)) {
      return problem(400, "Invalid invitation", "The invitation link is incomplete or invalid.");
    }
    const tokenHash = await hashOpaqueToken(body.token);
    const invitation = await env.DB.prepare(
      "SELECT i.id, i.organization_id, i.email, i.role, i.token_hash, i.expires_at, i.accepted_at, i.revoked_at, o.name AS organization_name " +
      "FROM organization_invitations i JOIN organizations o ON o.id = i.organization_id WHERE i.id = ? LIMIT 1"
    ).bind(body.invitation_id).first();
    if (!invitation || invitation.accepted_at || invitation.revoked_at || Date.parse(invitation.expires_at) <= Date.now() ||
        !constantTimeStringEqual(tokenHash, invitation.token_hash)) {
      return problem(400, "Invitation expired", "This invitation is invalid, revoked or expired. Ask the workspace administrator for a new invitation.");
    }
    if (await consumeRateLimit(env, "invitation-accept", invitation.email, request, 10)) {
      return problem(429, "Too many attempts", "Wait before trying to accept this invitation again.", { "retry-after": "900" });
    }
    const existingUser = await env.DB.prepare(
      "SELECT id, display_name, email_verified_at FROM users WHERE email = ? COLLATE NOCASE LIMIT 1"
    ).bind(invitation.email).first();
    if (existingUser && !existingUser.email_verified_at) {
      return problem(409, "Email verification required", "This email already has an unverified account. Verify that account before accepting the invitation.");
    }
    const existingCredential = existingUser ? await env.DB.prepare(
      "SELECT user_id FROM auth_credentials WHERE user_id = ? LIMIT 1"
    ).bind(existingUser.id).first() : null;
    const needsCredential = !existingCredential;
    if (needsCredential && (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 256 ||
        (!existingUser && !validString(body.display_name, 1, 160)))) {
        !validString(body.display_name, 1, 160) && !existingUser)) {
      return problem(400, "Account details required", "For a new account, provide your name and a password between 12 and 256 characters.");
    }
    const alreadyMember = existingUser ? await env.DB.prepare(
      "SELECT id FROM memberships WHERE organization_id = ? AND user_id = ? AND status = 'active' LIMIT 1"
    ).bind(invitation.organization_id, existingUser.id).first() : null;
    if (alreadyMember) return problem(409, "Already a member", "This account already belongs to the invited workspace.");

    const userId = existingUser?.id || crypto.randomUUID();
    const displayName = existingUser?.display_name || body.display_name.trim();
    const verifier = needsCredential ? await createPasswordVerifier(body.password) : null;
    const now = new Date().toISOString();
    const marker = now;
    const marker = new Date().toISOString() + ":" + crypto.randomUUID();
    const now = new Date().toISOString();
    const sessionId = crypto.randomUUID();
    const sessionToken = createOpaqueToken();
    const sessionHash = await hashOpaqueToken(sessionToken);
    const sessionExpires = new Date(Date.now() + identityConstants.sessionMaxAgeSeconds * 1000).toISOString();
    let results;
    try {
      results = await env.DB.batch([
        env.DB.prepare("UPDATE organization_invitations SET accepted_at = ? WHERE id = ? AND token_hash = ? AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ?")
          .bind(marker, invitation.id, tokenHash, now),
        env.DB.prepare("INSERT INTO users (id, email, display_name, email_verified_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM organization_invitations WHERE id = ? AND accepted_at = ?) AND NOT EXISTS (SELECT 1 FROM users WHERE email = ? COLLATE NOCASE)")
          .bind(userId, invitation.email, displayName, now, invitation.id, marker, invitation.email),
        env.DB.prepare("INSERT INTO auth_credentials (user_id, password_hash, password_salt, password_iterations) SELECT ?, ?, ?, ? WHERE ? = 1 AND EXISTS (SELECT 1 FROM users WHERE id = ?) AND EXISTS (SELECT 1 FROM organization_invitations WHERE id = ? AND accepted_at = ?) AND NOT EXISTS (SELECT 1 FROM auth_credentials WHERE user_id = ?)")
          .bind(userId, verifier?.hash || "", verifier?.salt || "", verifier?.iterations || 310000, needsCredential ? 1 : 0, userId, invitation.id, marker, userId),
        env.DB.prepare("INSERT INTO memberships (id, organization_id, user_id, role, status) SELECT ?, ?, ?, role, 'active' FROM organization_invitations WHERE id = ? AND accepted_at = ? AND NOT EXISTS (SELECT 1 FROM memberships WHERE organization_id = ? AND user_id = ?)")
          .bind(crypto.randomUUID(), invitation.organization_id, userId, invitation.id, marker, invitation.organization_id, userId),
        env.DB.prepare("INSERT INTO auth_sessions (id, user_id, token_hash, active_organization_id, expires_at) SELECT ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM memberships WHERE organization_id = ? AND user_id = ? AND status = 'active') AND EXISTS (SELECT 1 FROM organization_invitations WHERE id = ? AND accepted_at = ?)")
          .bind(sessionId, userId, sessionHash, invitation.organization_id, sessionExpires, invitation.organization_id, userId, invitation.id, marker),
        env.DB.prepare("INSERT INTO invitation_audit_events (id, organization_id, invitation_id, actor_user_id, event_type, created_at) SELECT ?, ?, ?, ?, 'accepted', ? WHERE EXISTS (SELECT 1 FROM organization_invitations WHERE id = ? AND accepted_at = ?)")
          .bind(crypto.randomUUID(), invitation.organization_id, invitation.id, userId, now, invitation.id, marker)
      ]);
    } catch {
      return problem(409, "Invitation could not be accepted", "The invitation or account changed while it was being accepted. Refresh and try again.");
    }
    if (!results?.[0]?.meta?.changes || !results?.[3]?.meta?.changes || !results?.[4]?.meta?.changes) {
      return problem(400, "Invitation could not be accepted", "This invitation has already been used or is no longer valid.");
    }
    return json({ accepted: true, organization: { id: invitation.organization_id, name: invitation.organization_name } }, 200, {
      "set-cookie": sessionCookie(sessionToken)
    });
  }

  return problem(404, "Not found", "The requested authentication route does not exist.");
}
