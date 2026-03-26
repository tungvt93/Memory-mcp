import type { Pool, PoolClient } from "pg";

export type InsertAuditInput = {
  request_id: string;
  action: string;
  target_type: string;
  target_id: string;
  actor: string;
  payload_snapshot?: Record<string, unknown> | null;
};

function client(pool: Pool, c?: PoolClient): Pool | PoolClient {
  return c ?? pool;
}

export async function insertAudit(
  pool: Pool,
  input: InsertAuditInput,
  tx?: PoolClient
): Promise<void> {
  const q = client(pool, tx);
  await q.query(
    `
    INSERT INTO audit_logs (request_id, action, target_type, target_id, actor, payload_snapshot)
    VALUES ($1, $2, $3, $4::uuid, $5, $6)
    `,
    [
      input.request_id,
      input.action,
      input.target_type,
      input.target_id,
      input.actor,
      input.payload_snapshot ?? null
    ]
  );
}
