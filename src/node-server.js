import { createServer } from "node:http";
import worker from "./index.js";
import { createDatabaseProvider } from "./adapters/database-provider.js";

const port = Number(process.env.PORT || 3000);
const appBaseUrl = new URL(process.env.APP_BASE_URL || "http://localhost:3000");
const databaseProvider = process.env.DATABASE_PROVIDER || "libsql";

if (databaseProvider !== "libsql") {
  throw new Error(
    "The Node.js runtime currently supports DATABASE_PROVIDER=libsql. " +
    "D1 is supplied by the Cloudflare Worker runtime; PostgreSQL is not implemented yet."
  );
}

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required when running Odysseus on Node.js.");

const { createClient } = await import("@libsql/client");
const client = createClient({
  url: process.env.DATABASE_URL,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined
});
const env = {
  DATABASE_PROVIDER: databaseProvider,
  DB: createDatabaseProvider({ provider: databaseProvider, client }),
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
