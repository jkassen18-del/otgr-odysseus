import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const directory = "migrations-postgres";
const files = readdirSync(directory).filter((file) => /^\d{4}_[a-z0-9_-]+\.sql$/.test(file)).sort();
if (files.length === 0) throw new Error("No PostgreSQL migrations were found.");
const versions = files.map((file) => Number(file.slice(0, 4)));
if (new Set(versions).size !== versions.length) throw new Error("PostgreSQL migration versions must be unique.");

for (let index = 0; index < files.length; index += 1) {
  if (versions[index] !== index + 1) throw new Error("PostgreSQL migration versions must be contiguous: " + files[index]);
  const sql = readFileSync(join(directory, files[index]), "utf8");
  if (!sql.trim() || !/CREATE TABLE|ALTER TABLE/i.test(sql)) {
    throw new Error("PostgreSQL migration is empty or contains no schema DDL: " + files[index]);
  }
  if (/\bPRAGMA\b|strftime\s*\(|COLLATE\s+NOCASE|AUTOINCREMENT|INSERT\s+OR\s+REPLACE/i.test(sql)) {
    throw new Error("SQLite-only syntax found in PostgreSQL migration: " + files[index]);
  }
  if (/DROP\s+TABLE|DROP\s+DATABASE/i.test(sql)) {
    throw new Error("Destructive PostgreSQL DDL requires explicit migration review: " + files[index]);
  }
}
console.log("Validated " + files.length + " PostgreSQL migration(s): " + files.join(", "));
