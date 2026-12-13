import { createServer } from "node:http";
import worker from "./index.js";
import { createDatabaseProvider } from "./adapters/database-provider.js";

const port = Number(process.env.PORT || 3000);
const appBaseUrl = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
const databaseProvider = process.env.DATABASE_PROVIDER || "libsql";
const databaseUrl = process.env.DATABASE_URL;

function integerSetting(name, fallback, minimum = 1) {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new Error(name + " must be an integer greater than or equal to " + minimum + ".");
  }
  return value;
}

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required when running Odysseus on Node.js.");
}

let databaseClient;
if (databaseProvider === "libsql") {
  const { createClient } = await import("@libsql/client");
  databaseClient = createClient({
    url: databaseUrl,
    authToken: process.env.DATABASE_AUTH_TOKEN || undefined
  });
} else if (databaseProvider === "postgres") {
  const sslMode = (process.env.DATABASE_SSL || "require").toLowerCase();
  if (!["disable", "require"].includes(sslMode)) {
    throw new Error("DATABASE_SSL must be either 'disable' or 'require'.");
  }
  const { Pool } = await import("pg");
  databaseClient = new Pool({
    connectionString: databaseUrl,
    max: integerSetting("DATABASE_POOL_MAX", 10),
    idleTimeoutMillis: integerSetting("DATABASE_IDLE_TIMEOUT_MS", 30000, 0),
    connectionTimeoutMillis: integerSetting("DATABASE_CONNECTION_TIMEOUT_MS", 5000),
    ...(sslMode === "require" ? {
      ssl: {
        rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false"
      }
    } : {})
  });
  databaseClient.on("error", (error) => {
    const code = typeof error?.code === "string" ? error.code : "unknown";
    process.stderr.write("PostgreSQL idle connection error (" + code + ")\\n");
  });
} else {
  throw new Error(
    "Unsupported DATABASE_PROVIDER '" + databaseProvider +
    "' for the Node.js runtime. Supported providers: libsql, postgres."
  );
}

const env = {
  DATABASE_PROVIDER: databaseProvider,
  DB: createDatabaseProvider({ provider: databaseProvider, client: databaseClient }),
  APP_BASE_URL: appBaseUrl.origin,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  AUTH_EMAIL_FROM: process.env.AUTH_EMAIL_FROM,
  ACCESS_TEAM_DOMAIN: process.env.ACCESS_TEAM_DOMAIN,
  ACCESS_AUD: process.env.ACCESS_AUD
};

async function readBody(request, maximumBytes = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maximumBytes) throw new RangeError("Request body too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const server = createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method || "GET";
    const url = new URL(incoming.url || "/", appBaseUrl);
    const headers = new Headers();
    for (const [name, value] of Object.entries(incoming.headers)) {
      if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(", ") : value);
    }
    headers.delete("x-odysseus-client-address");
    if (incoming.socket.remoteAddress) headers.set("x-odysseus-client-address", incoming.socket.remoteAddress);

    const init = { method, headers };
    if (method !== "GET" && method !== "HEAD") {
      init.body = await readBody(incoming);
      init.duplex = "half";
    }
    const response = await worker.fetch(new Request(url, init), env);
    outgoing.statusCode = response.status;
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") outgoing.setHeader(name, value);
    });
    const cookies = response.headers.getSetCookie?.() || [];
    if (cookies.length) outgoing.setHeader("set-cookie", cookies);
    outgoing.end(method === "HEAD" ? undefined : Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    const tooLarge = error instanceof RangeError;
    outgoing.statusCode = tooLarge ? 413 : 500;
    outgoing.setHeader("content-type", "application/problem+json; charset=utf-8");
    outgoing.setHeader("cache-control", "no-store");
    outgoing.end(JSON.stringify({
      type: "about:blank",
      title: tooLarge ? "Payload too large" : "Service unavailable",
      status: outgoing.statusCode,
      detail: tooLarge ? "The request body exceeds the server limit." : "Odysseus could not complete the request."
    }));
  }
});
server.listen(port, "0.0.0.0", () => process.stdout.write("Odysseus listening on port " + port + "\n"));
function shutdown() {
  server.close(async () => { await env.DB.close(); process.exit(0); });
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
