import dotenv from "dotenv";
import type { Pool } from "pg";
import { createPool } from "../../persistence/pg/pool.js";

dotenv.config();

const SKIP = process.env.SKIP_INTEGRATION === "1";

export async function getIntegrationPool(): Promise<Pool | null> {
  if (SKIP) return null;
  let pool: Pool | undefined;
  try {
    pool = createPool();
    await Promise.race([
      pool.query("SELECT 1"),
      new Promise<never>((_, rej) =>
        setTimeout(() => rej(new Error("integration db timeout")), 8_000)
      )
    ]);
    return pool;
  } catch {
    try {
      await pool?.end();
    } catch {
      /* ignore */
    }
    return null;
  }
}

export async function deleteMemoriesByWorkspaces(
  pool: Pool,
  workspaceIds: string[]
): Promise<void> {
  if (workspaceIds.length === 0) return;
  await pool.query(`DELETE FROM memories WHERE workspace_id = ANY($1::text[])`, [
    workspaceIds
  ]);
}
