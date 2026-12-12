import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const directory = "migrations";
const files = readdirSync(directory).filter((file) => /^\d+_[a-z0-9_-]+\.sql$/.test(file)).sort();
if (files.length === 0) throw new Error("No ordered SQL migrations were found.");
const versions = files.map((file) => Number(file.split("_", 1)[0]));
if (new Set(versions).size !== versions.length) throw new Error("Migration version numbers must be unique.");
for (const file of files) {
  const sql = readFileSync(join(directory, file), "utf8");
  if (!sql.trim() || !/CREATE TABLE/i.test(sql)) throw new Error("Migration is empty or has no table DDL: " + file);
  if (/DROP TABLE|DROP DATABASE/i.test(sql)) throw new Error("Destructive DDL requires an explicit migration review: " + file);
}
console.log("Validated " + files.length + " migration file(s): " + files.join(", "));
