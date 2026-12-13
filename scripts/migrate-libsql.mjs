import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required.");
const client = createClient({
  url: process.env.DATABASE_URL,
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined
});
const directory = fileURLToPath(new URL("../migrations/", import.meta.url));
const files = readdirSync(directory).filter((file) => /^\d+_[a-z0-9_-]+\.sql$/.test(file)).sort();

try {
  await client.execute("PRAGMA foreign_keys = ON");
  await client.execute(
    "CREATE TABLE IF NOT EXISTS odysseus_schema_migrations (" +
    "filename TEXT PRIMARY KEY NOT NULL, " +
    "applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')))"
  );
  for (const filename of files) {
    const existing = await client.execute({
      sql: "SELECT filename FROM odysseus_schema_migrations WHERE filename = ?",
      args: [filename]
    });
    if (existing.rows.length) continue;
    const sql = readFileSync(join(directory, filename), "utf8");
    try {
      await client.executeMultiple(
        "BEGIN;\n" + sql +
        "\nINSERT INTO odysseus_schema_migrations (filename) VALUES ('" + filename + "');\nCOMMIT;"
      );
      process.stdout.write("Applied " + filename + "\n");
    } catch (error) {
      try { await client.execute("ROLLBACK"); } catch { /* The connection may already have rolled back. */ }
      throw new Error("Migration failed: " + filename, { cause: error });
    }
  }
} finally {
  await client.close();
}
