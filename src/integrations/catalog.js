const definitions = [
  ["collaboration", ["slack", "microsoft-teams", "microsoft-365", "google-workspace", "google-calendar"]],
  ["crm", ["salesforce", "hubspot", "pipedrive", "freshsales"]],
  ["engineering", ["jira", "github", "gitlab", "bitbucket", "linear", "confluence"]],
  ["observability", ["datadog", "splunk", "new-relic", "pagerduty", "opsgenie", "grafana", "nagios", "prtg", "zabbix"]],
  ["identity", ["okta", "microsoft-entra-id", "onelogin"]],
  ["asset-management", ["servicenow", "jamf", "microsoft-intune", "workspace-one", "asset-panda"]],
  ["hris", ["workday", "bamboohr", "rippling"]],
  ["commerce", ["shopify", "stripe", "chargebee", "recurly"]],
  ["telephony", ["twilio", "aircall", "cloudtalk", "justcall", "whatsapp-business"]],
  ["analytics", ["qualtrics", "segment", "tableau", "power-bi", "looker"]],
  ["security-compliance", ["traceless", "spearagentic"]],
  ["automation", ["zapier", "power-automate", "clockify", "toggl"]]
];

const descriptions = {
  slack: "Create tickets from messages and publish ticket updates to channels.",
  "microsoft-teams": "Create and manage tickets from Microsoft Teams conversations.",
  "microsoft-365": "Surface ticket context and actions across Microsoft 365.",
  "google-workspace": "Connect Gmail and Workspace workflows to service requests.",
  "google-calendar": "Synchronise ticket deadlines and scheduled follow-ups.",
  salesforce: "Link tickets with Salesforce accounts, contacts and opportunities.",
  hubspot: "Expose HubSpot contact and company context on tickets.",
  pipedrive: "Synchronise sales contacts, organisations and ticket activity.",
  freshsales: "Show Freshsales customer and deal context.",
  jira: "Link Odysseus tickets with Jira issues and workflow state.",
  github: "Link tickets to GitHub issues, pull requests, commits and deployments.",
  gitlab: "Link tickets to GitLab issues, merge requests and pipelines.",
  bitbucket: "Connect tickets with Bitbucket repositories and pull requests.",
  linear: "Synchronise tickets with Linear issues and project workflows.",
  confluence: "Attach Confluence knowledge articles and runbooks to tickets.",
  datadog: "Create or enrich tickets from Datadog monitors and events.",
  splunk: "Route Splunk security and observability events into service workflows.",
  "new-relic": "Create tickets from New Relic alerts and incidents.",
  pagerduty: "Synchronise incident lifecycle and escalation context.",
  opsgenie: "Connect alerts, on-call schedules and incident state.",
  grafana: "Create tickets from Grafana alerts and link dashboards.",
  nagios: "Ingest infrastructure alerts from Nagios.",
  prtg: "Ingest infrastructure and network monitoring alerts from PRTG.",
  zabbix: "Ingest infrastructure events and problem notifications from Zabbix.",
  okta: "Enterprise SSO and lifecycle provisioning through Okta.",
  "microsoft-entra-id": "Enterprise SSO and identity lifecycle through Microsoft Entra ID.",
  onelogin: "Enterprise SSO and identity provisioning through OneLogin.",
  servicenow: "Synchronise incidents and asset context with ServiceNow.",
  jamf: "Attach Apple device inventory and management context.",
  "microsoft-intune": "Attach managed endpoint and compliance context.",
  "workspace-one": "Connect Workspace ONE device inventory and compliance.",
  "asset-panda": "Look up asset inventory and link assets to tickets.",
  workday: "Use employee lifecycle and organisation data for service workflows.",
  bamboohr: "Use employee profiles and lifecycle events for routing.",
  rippling: "Connect employee lifecycle and IT provisioning workflows.",
  shopify: "Look up orders and subscription context from tickets.",
  stripe: "Look up customer, subscription and payment context.",
  chargebee: "Connect subscription entitlements and billing context.",
  recurly: "Connect subscription and billing context.",
  twilio: "Enable programmable voice, SMS and call activity logging.",
  aircall: "Connect call events, caller context and ticket activity.",
  cloudtalk: "Connect call events and caller context.",
  justcall: "Connect call events and caller context.",
  "whatsapp-business": "Turn WhatsApp Business conversations into service requests.",
  qualtrics: "Route survey feedback and low satisfaction scores into workflows.",
  segment: "Publish service events to customer data pipelines.",
  tableau: "Expose service reporting data to Tableau.",
  "power-bi": "Expose service reporting data to Microsoft Power BI.",
  looker: "Expose service reporting data to Looker.",
  traceless: "Connect fraud and sensitive-communication risk signals.",
  spearagentic: "Surface fraud and compliance monitoring signals.",
  zapier: "Connect Odysseus events to thousands of external workflows.",
  "power-automate": "Trigger enterprise Power Automate flows from service events.",
  clockify: "Track time spent against tickets.",
  toggl: "Track time spent against tickets."
};

export const INTEGRATION_CATALOG = Object.freeze(definitions.flatMap(([category, ids]) =>
  ids.map((id) => Object.freeze({
    id,
    category,
    description: descriptions[id],
    availability: "catalog",
    connection: "not_configured",
    authentication: "customer_credentials_required"
  }))
));

export function listIntegrationCatalog() {
  return INTEGRATION_CATALOG.map((entry) => ({ ...entry }));
}

export function isSafeWebhookUrl(value) {
  if (typeof value !== "string" || value.length > 2048) return false;
  let url;
  try { url = new URL(value); } catch { return false; }
  if (url.protocol !== "https:" || url.username || url.password) return false;
  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return false;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) return false;
  if (host === "::1" || host.startsWith("[fc") || host.startsWith("[fd") || host.startsWith("[fe80:")) return false;
  return true;
}

function toHex(bytes) {
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function constantTimeEqual(left, right) {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

export async function signWebhookPayload(secret, timestamp, rawBody) {
  if (typeof secret !== "string" || secret.length < 32) throw new Error("Webhook secret must contain at least 32 characters.");
  if (!/^\d{10}$/.test(String(timestamp))) throw new Error("Webhook timestamp must be Unix seconds.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(String(timestamp) + "." + rawBody));
  return "sha256=" + toHex(signature);
}

export async function verifyWebhookRequest({ secret, timestamp, signature, rawBody, now = Math.floor(Date.now() / 1000), toleranceSeconds = 300 }) {
  if (typeof rawBody !== "string" || rawBody.length > 256 * 1024) return false;
  if (!/^\d{10}$/.test(String(timestamp)) || !Number.isInteger(now) || !Number.isInteger(toleranceSeconds) || toleranceSeconds < 1 || toleranceSeconds > 900) return false;
  const sentAt = Number(timestamp);
  if (Math.abs(now - sentAt) > toleranceSeconds) return false;
  if (typeof signature !== "string" || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  let expected;
  try { expected = await signWebhookPayload(secret, String(timestamp), rawBody); } catch { return false; }
  return constantTimeEqual(expected, signature);
}
