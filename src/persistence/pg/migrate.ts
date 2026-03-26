import dotenv from "dotenv";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createPool } from "./pool.js";

const MIGRATIONS = [
  { id: "0001_init", file: "0001_init.sql" },
  { id: "0002_phase2_indexes", file: "0002_phase2_indexes.sql" }
] as const;

async function main() {
  dotenv.config({ override: true });
  const pool = createPool();
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    const __filename = fileURLToPath(import.meta.url);
    const __dirname = path.dirname(__filename);

    for (const m of MIGRATIONS) {
      const already = await pool.query(
        "SELECT 1 FROM schema_migrations WHERE id = $1",
        [m.id]
      );
      if (already.rowCount && already.rowCount > 0) {
        console.log(`Migration ${m.id} already applied`);
        continue;
      }

      const sqlPath = path.join(__dirname, "migrations", m.file);
      const sql = await readFile(sqlPath, "utf8");

      await pool.query("BEGIN");
      try {
        await pool.query(sql);
        await pool.query("INSERT INTO schema_migrations (id) VALUES ($1)", [
          m.id
        ]);
        await pool.query("COMMIT");
        console.log(`Applied migration ${m.id}`);
      } catch (err) {
        try {
          await pool.query("ROLLBACK");
        } catch {
          // ignore
        }
        throw err;
      }
    }
  } catch (err) {
    console.error(err);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

await main();
