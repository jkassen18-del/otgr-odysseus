/**
 * Native provider registry.
 *
 * These descriptors are preparation metadata, not live provider adapters.
 * A provider must not be reported as connected until its OAuth/credential
 * lifecycle, tenant-scoped persistence and API contract tests are implemented.
 */

const providers = [
  {
    id: "microsoft-teams",
    name: "Microsoft Teams",
    category: "collaboration",
    authentication: "microsoft-graph-oauth",
    authorizationUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    tokenUrl: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    scopes: ["openid", "profile", "offline_access", "User.Read", "Channel.ReadBasic.All", "ChannelMessage.Send"],
    capabilities: ["ticket_notifications", "message_to_ticket", "ticket_actions"],
    credentialMode: "tenant_secret_store",
    implementationStatus: "prepared",
    connection: "not_configured"
  },
  {
    id: "slack",
    name: "Slack",
    category: "collaboration",
    authentication: "oauth2_bot",
    authorizationUrl: "https://slack.com/oauth/v2/authorize",
    tokenUrl: "https://slack.com/api/oauth.v2.access",
    scopes: ["chat:write", "channels:history", "groups:history", "im:history", "mpim:history", "commands"],
    capabilities: ["ticket_notifications", "message_to_ticket", "ticket_actions"],
    credentialMode: "tenant_secret_store",
    implementationStatus: "prepared",
    connection: "not_configured"
  },
  {
    id: "github",
    name: "GitHub",
    category: "engineering",
    authentication: "github_app",
    authorizationUrl: "https://github.com/apps",
    tokenUrl: null,
    permissions: {
      metadata: "read",
      issues: "write",
      pull_requests: "read"
    },
    capabilities: ["link_issues", "link_pull_requests", "ticket_from_issue", "ticket_activity_sync"],
    credentialMode: "tenant_secret_store",
    implementationStatus: "prepared",
    connection: "not_configured"
  },
  {
    id: "linear",
    name: "Linear",
    category: "engineering",
    authentication: "oauth2",
    authorizationUrl: "https://linear.app/oauth/authorize",
    tokenUrl: "https://api.linear.app/oauth/token",
    scopes: ["read", "write", "issues:create", "comments:create"],
    capabilities: ["create_issues", "sync_issue_status", "sync_comments", "link_projects"],
    credentialMode: "tenant_secret_store",
    implementationStatus: "prepared",
    connection: "not_configured"
  }
];

export const NATIVE_INTEGRATION_PROVIDERS = Object.freeze(
  providers.map((provider) => Object.freeze({
    ...provider,
    scopes: provider.scopes ? Object.freeze([...provider.scopes]) : undefined,
    capabilities: Object.freeze([...provider.capabilities]),
    permissions: provider.permissions ? Object.freeze({ ...provider.permissions }) : undefined
  }))
);

export function listNativeIntegrationProviders() {
  return NATIVE_INTEGRATION_PROVIDERS.map((provider) => ({
    ...provider,
    scopes: provider.scopes ? [...provider.scopes] : undefined,
    capabilities: [...provider.capabilities],
    permissions: provider.permissions ? { ...provider.permissions } : undefined
  }));
}

export function getNativeIntegrationProvider(providerId) {
  const provider = NATIVE_INTEGRATION_PROVIDERS.find((entry) => entry.id === providerId);
  if (!provider) return null;
  return {
    ...provider,
    scopes: provider.scopes ? [...provider.scopes] : undefined,
    capabilities: [...provider.capabilities],
    permissions: provider.permissions ? { ...provider.permissions } : undefined
  };
}
