import test from "node:test";
import assert from "node:assert/strict";
import {
  NATIVE_INTEGRATION_PROVIDERS,
  getNativeIntegrationProvider,
  listNativeIntegrationProviders
} from "../src/integrations/providers.js";

test("native provider registry prepares the first four priority integrations", () => {
  const providers = listNativeIntegrationProviders();
  assert.deepEqual(providers.map((provider) => provider.id), [
    "microsoft-teams",
    "slack",
    "github",
    "linear"
  ]);
  assert.equal(new Set(providers.map((provider) => provider.id)).size, providers.length);
});

test("prepared providers are never represented as connected", () => {
  for (const provider of NATIVE_INTEGRATION_PROVIDERS) {
    assert.equal(provider.implementationStatus, "prepared", provider.id);
    assert.equal(provider.connection, "not_configured", provider.id);
    assert.equal(provider.credentialMode, "tenant_secret_store", provider.id);
    assert.ok(provider.capabilities.length > 0, provider.id);
  }
});

test("OAuth providers declare authorization, token and least-privilege scope metadata", () => {
  for (const provider of NATIVE_INTEGRATION_PROVIDERS.filter((entry) => entry.authentication.startsWith("oauth"))) {
    assert.match(provider.authorizationUrl, /^https:\/\//, provider.id);
    assert.match(provider.tokenUrl, /^https:\/\//, provider.id);
    assert.ok(provider.scopes.length > 0, provider.id);
  }
});

test("GitHub App uses installation permissions rather than broad OAuth scopes", () => {
  const github = getNativeIntegrationProvider("github");
  assert.equal(github.authentication, "github_app");
  assert.deepEqual(github.permissions, {
    metadata: "read",
    issues: "write",
    pull_requests: "read"
  });
  assert.equal(github.scopes, undefined);
});

test("provider lookup returns an isolated copy and unknown providers return null", () => {
  const provider = getNativeIntegrationProvider("slack");
  provider.capabilities.push("unexpected");
  assert.equal(getNativeIntegrationProvider("slack").capabilities.includes("unexpected"), false);
  assert.equal(getNativeIntegrationProvider("missing-provider"), null);
});
