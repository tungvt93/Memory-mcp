import type { Pool, PoolClient } from "pg";
import type { ForgetMode } from "../contracts/taxonomy.js";
import type { InsertMemoryRow, MemoryFactRow, MemoryRow } from "./types.js";
import type { MemoryType } from "../contracts/taxonomy.js";

function db(pool: Pool, tx?: PoolClient): Pool | PoolClient {
  return tx ?? pool;
}

function mapMemoryRow(r: Record<string, unknown>): MemoryRow {
  const tags = r.tags;
  let tagArr: string[] = [];
  if (Array.isArray(tags)) tagArr = tags.map(String);
  else if (typeof tags === "string") {
    try {
      const parsed = JSON.parse(tags) as unknown;
      tagArr = Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      tagArr = [];
    }
  }

  return {
    id: String(r.id),
    scope_level: r.scope_level as MemoryRow["scope_level"],
    workspace_id: String(r.workspace_id),
    project_id: r.project_id == null ? null : String(r.project_id),
    agent_id: r.agent_id == null ? null : String(r.agent_id),
    task_id: r.task_id == null ? null : String(r.task_id),
    session_id: r.session_id == null ? null : String(r.session_id),
    memory_type: r.memory_type as MemoryRow["memory_type"],
    title: String(r.title),
    content: String(r.content),
    summary: String(r.summary),
    importance_score: Number(r.importance_score),
    confidence_score: Number(r.confidence_score),
    source_type: r.source_type as MemoryRow["source_type"],
    source_ref: r.source_ref == null ? null : String(r.source_ref),
    tags: tagArr,
    status: r.status as MemoryRow["status"],
    expires_at: r.expires_at == null ? null : String(r.expires_at),
    version: Number(r.version),
    created_by: String(r.created_by),
    updated_by: String(r.updated_by),
    created_at: String(r.created_at),
    updated_at: String(r.updated_at),
    last_accessed_at: r.last_accessed_at == null ? null : String(r.last_accessed_at)
  };
}

export async function insertMemory(
  pool: Pool,
  row: InsertMemoryRow,
  tx?: PoolClient
): Promise<string> {
  const q = db(pool, tx);
  const res = await q.query(
    `
    INSERT INTO memories (
      scope_level, workspace_id, project_id, agent_id, task_id, session_id,
      memory_type, title, content, summary,
      importance_score, confidence_score,
      source_type, source_ref, tags,
      expires_at, created_by, updated_by
    )
    VALUES (
      $1::scope_level, $2, $3, $4, $5, $6,
      $7::memory_type, $8, $9, $10,
      $11, $12,
      $13::source_type, $14, $15::jsonb,
      $16, $17, $18
    )
    RETURNING id
    `,
    [
      row.scope_level,
      row.workspace_id,
      row.project_id ?? null,
      row.agent_id ?? null,
      row.task_id ?? null,
      row.session_id ?? null,
      row.memory_type,
      row.title,
      row.content,
      row.summary,
      row.importance_score,
      row.confidence_score,
      row.source_type,
      row.source_ref ?? null,
      JSON.stringify(row.tags),
      row.expires_at ?? null,
      row.created_by,
      row.updated_by
    ]
  );

  const id = res.rows[0]?.id;
  if (!id) throw new Error("insertMemory: missing id");
  return String(id);
}

export async function getMemoryById(
  pool: Pool,
  memory_id: string
): Promise<MemoryRow | null> {
  const res = await pool.query(
    `SELECT * FROM memories WHERE id = $1::uuid LIMIT 1`,
    [memory_id]
  );
  if (!res.rows[0]) return null;
  return mapMemoryRow(res.rows[0] as Record<string, unknown>);
}

export async function getMemoriesByIds(
  pool: Pool,
  memory_ids: string[],
  workspace_id: string
): Promise<MemoryRow[]> {
  if (memory_ids.length === 0) return [];
  const res = await pool.query(
    `
    SELECT *
    FROM memories
    WHERE id = ANY($1::uuid[])
      AND workspace_id = $2
    `,
    [memory_ids, workspace_id]
  );
  return res.rows.map((r) => mapMemoryRow(r as Record<string, unknown>));
}

export type ScopeGuard = {
  workspace_id: string;
  project_id?: string | null;
};

/**
 * Fetch memory if it exists and belongs to the same workspace (and optional project match).
 */
export async function getMemoryByIdScoped(
  pool: Pool,
  memory_id: string,
  guard: ScopeGuard
): Promise<MemoryRow | null> {
  const res = await pool.query(
    `
    SELECT * FROM memories
    WHERE id = $1::uuid
      AND workspace_id = $2
      AND (
        $3::text IS NULL
        OR project_id IS NOT DISTINCT FROM $3::text
      )
    LIMIT 1
    `,
    [memory_id, guard.workspace_id, guard.project_id ?? null]
  );
  if (!res.rows[0]) return null;
  return mapMemoryRow(res.rows[0] as Record<string, unknown>);
}

export async function findActiveDuplicateByNormalizedContent(
  pool: Pool,
  params: {
    workspace_id: string;
    scope_level: string;
    project_id: string | null;
    agent_id: string | null;
    task_id: string | null;
    session_id: string | null;
    normalized_content: string;
    exclude_memory_id?: string | null;
  }
): Promise<string | null> {
  const res = await pool.query(
    `
    SELECT id
    FROM memories
    WHERE workspace_id = $1
      AND status = 'active'
      AND scope_level = $2::scope_level
      AND project_id IS NOT DISTINCT FROM $3
      AND agent_id IS NOT DISTINCT FROM $4
      AND task_id IS NOT DISTINCT FROM $5
      AND session_id IS NOT DISTINCT FROM $6
      AND lower(trim(both from regexp_replace(content, '[[:space:]]+', ' ', 'g'))) = $7
      AND ($8::uuid IS NULL OR id <> $8::uuid)
    LIMIT 1
    `,
    [
      params.workspace_id,
      params.scope_level,
      params.project_id,
      params.agent_id,
      params.task_id,
      params.session_id,
      params.normalized_content,
      params.exclude_memory_id ?? null
    ]
  );
  const id = res.rows[0]?.id;
  return id ? String(id) : null;
}

export type DegradedSearchFilters = {
  workspace_id: string;
  project_id?: string | null;
  agent_id?: string | null;
  task_id?: string | null;
  session_id?: string | null;
  memory_types?: string[];
  tags?: string[];
  min_confidence?: number;
  /** Each term is ANDed with ILIKE on title/summary */
  query_terms?: string[];
  time_range?: { from?: string; to?: string };
  limit: number;
};

export async function searchMemoriesDegraded(
  pool: Pool,
  filters: DegradedSearchFilters
): Promise<MemoryRow[]> {
  const clauses: string[] = [
    "workspace_id = $1",
    "status = 'active'",
    "(expires_at IS NULL OR expires_at > now())"
  ];
  const values: unknown[] = [filters.workspace_id];
  let i = 2;

  const addNullableEq = (col: string, v: string | null | undefined) => {
    if (v === undefined) return;
    if (v === null) {
      clauses.push(`${col} IS NULL`);
      return;
    }
    clauses.push(`${col} = $${i++}`);
    values.push(v);
  };

  addNullableEq("project_id", filters.project_id);
  addNullableEq("agent_id", filters.agent_id);
  addNullableEq("task_id", filters.task_id);
  addNullableEq("session_id", filters.session_id);

  if (filters.memory_types && filters.memory_types.length > 0) {
    clauses.push(`memory_type = ANY($${i}::memory_type[])`);
    values.push(filters.memory_types);
    i++;
  }

  if (filters.tags && filters.tags.length > 0) {
    clauses.push(`tags @> $${i}::jsonb`);
    values.push(JSON.stringify(filters.tags));
    i++;
  }

  if (typeof filters.min_confidence === "number") {
    clauses.push(`confidence_score >= $${i}`);
    values.push(filters.min_confidence);
    i++;
  }

  if (filters.time_range?.from) {
    clauses.push(`updated_at >= $${i}::timestamptz`);
    values.push(filters.time_range.from);
    i++;
  }
  if (filters.time_range?.to) {
    clauses.push(`updated_at <= $${i}::timestamptz`);
    values.push(filters.time_range.to);
    i++;
  }

  if (filters.query_terms && filters.query_terms.length > 0) {
    for (const term of filters.query_terms) {
      if (!term) continue;
      const p = `%${term}%`;
      clauses.push(
        `(title ILIKE $${i} OR summary ILIKE $${i} OR content ILIKE $${i})`
      );
      values.push(p);
      i++;
    }
  }

  const whereSql = clauses.join(" AND ");
  const limitIdx = i;
  values.push(Math.min(Math.max(filters.limit, 1), 50));

  const sql = `
    SELECT *
    FROM memories
    WHERE ${whereSql}
    ORDER BY last_accessed_at DESC NULLS LAST, updated_at DESC
    LIMIT $${limitIdx}
  `;

  const res = await pool.query(sql, values);
  return res.rows.map((r) => mapMemoryRow(r as Record<string, unknown>));
}

function forgetModeToStatus(mode: ForgetMode): MemoryRow["status"] {
  if (mode === "archive") return "archived";
  if (mode === "delete") return "deleted";
  return "expired";
}

export async function updateMemoryStatusForget(
  pool: Pool,
  params: {
    memory_id: string;
    workspace_id: string;
    project_id?: string | null;
    mode: ForgetMode;
    updated_by: string;
    reason?: string;
  },
  tx?: PoolClient
): Promise<MemoryRow | null> {
  const q = db(pool, tx);
  const newStatus = forgetModeToStatus(params.mode);
  const res = await q.query(
    `
    UPDATE memories
    SET
      status = $1::memory_status,
      updated_at = now(),
      updated_by = $2,
      version = version + 1
    WHERE id = $3::uuid
      AND workspace_id = $4
      AND (
        $5::text IS NULL
        OR project_id IS NOT DISTINCT FROM $5::text
      )
    RETURNING *
    `,
    [
      newStatus,
      params.updated_by,
      params.memory_id,
      params.workspace_id,
      params.project_id ?? null
    ]
  );
  if (!res.rows[0]) return null;
  return mapMemoryRow(res.rows[0] as Record<string, unknown>);
}

export async function touchLastAccessedAt(
  pool: Pool,
  memory_ids: string[],
  tx?: PoolClient
): Promise<void> {
  if (memory_ids.length === 0) return;
  const q = db(pool, tx);
  await q.query(
    `
    UPDATE memories
    SET last_accessed_at = now()
    WHERE id = ANY($1::uuid[])
    `,
    [memory_ids]
  );
}

export type UpsertEmbeddingInput = {
  memory_id: string;
  embedding_model: string;
  embedding_version: string;
  embedding_dimension: number;
  qdrant_point_id: string | null;
  index_status: "indexed" | "pending" | "failed";
  last_indexed_at: string | null;
  index_error: string | null;
};

export async function upsertMemoryEmbedding(
  pool: Pool,
  row: UpsertEmbeddingInput,
  tx?: PoolClient
): Promise<void> {
  const q = db(pool, tx);
  await q.query(
    `
    INSERT INTO memory_embeddings (
      memory_id,
      embedding_model,
      embedding_version,
      embedding_dimension,
      qdrant_point_id,
      index_status,
      last_indexed_at,
      index_error
    )
    VALUES (
      $1::uuid, $2, $3, $4, $5, $6, $7::timestamptz, $8
    )
    ON CONFLICT (memory_id) DO UPDATE SET
      embedding_model = EXCLUDED.embedding_model,
      embedding_version = EXCLUDED.embedding_version,
      embedding_dimension = EXCLUDED.embedding_dimension,
      qdrant_point_id = EXCLUDED.qdrant_point_id,
      index_status = EXCLUDED.index_status,
      last_indexed_at = EXCLUDED.last_indexed_at,
      index_error = EXCLUDED.index_error
    `,
    [
      row.memory_id,
      row.embedding_model,
      row.embedding_version,
      row.embedding_dimension,
      row.qdrant_point_id,
      row.index_status,
      row.last_indexed_at,
      row.index_error
    ]
  );
}

export type UpdateMemoryPatch = {
  title?: string;
  content?: string;
  summary?: string;
  tags?: string[];
  importance_score?: number;
  confidence_score?: number;
  expires_at?: string | null;
  memory_type?: MemoryType;
};

function mapFactRow(r: Record<string, unknown>): MemoryFactRow {
  return {
    id: String(r.id),
    memory_id: String(r.memory_id),
    subject: String(r.subject),
    predicate: String(r.predicate),
    object: String(r.object),
    confidence: Number(r.confidence),
    is_current: Boolean(r.is_current),
    valid_from: r.valid_from == null ? null : String(r.valid_from),
    valid_to: r.valid_to == null ? null : String(r.valid_to)
  };
}

/**
 * Applies patch and bumps version. Returns null if memory not found or version mismatch.
 */
export async function updateMemoryIfVersion(
  pool: Pool,
  params: {
    memory_id: string;
    workspace_id: string;
    expected_version: number;
    patch: UpdateMemoryPatch;
    updated_by: string;
  },
  tx?: PoolClient
): Promise<MemoryRow | null> {
  const q = db(pool, tx);
  const parts: string[] = [];
  const vals: unknown[] = [];
  let i = 1;
  const p = params.patch;

  if (p.title !== undefined) {
    parts.push(`title = $${i++}`);
    vals.push(p.title);
  }
  if (p.content !== undefined) {
    parts.push(`content = $${i++}`);
    vals.push(p.content);
  }
  if (p.summary !== undefined) {
    parts.push(`summary = $${i++}`);
    vals.push(p.summary);
  }
  if (p.tags !== undefined) {
    parts.push(`tags = $${i++}::jsonb`);
    vals.push(JSON.stringify(p.tags));
  }
  if (p.importance_score !== undefined) {
    parts.push(`importance_score = $${i++}`);
    vals.push(p.importance_score);
  }
  if (p.confidence_score !== undefined) {
    parts.push(`confidence_score = $${i++}`);
    vals.push(p.confidence_score);
  }
  if (p.expires_at !== undefined) {
    parts.push(`expires_at = $${i++}::timestamptz`);
    vals.push(p.expires_at);
  }
  if (p.memory_type !== undefined) {
    parts.push(`memory_type = $${i++}::memory_type`);
    vals.push(p.memory_type);
  }

  if (parts.length === 0) {
    return null;
  }

  parts.push("version = version + 1");
  parts.push("updated_at = now()");
  parts.push(`updated_by = $${i++}`);
  vals.push(params.updated_by);

  const idPh = i++;
  const wsPh = i++;
  const verPh = i++;
  vals.push(params.memory_id, params.workspace_id, params.expected_version);

  const res = await q.query(
    `
    UPDATE memories
    SET ${parts.join(", ")}
    WHERE id = $${idPh}::uuid
      AND workspace_id = $${wsPh}
      AND version = $${verPh}
    RETURNING *
    `,
    vals
  );
  if (!res.rows[0]) return null;
  return mapMemoryRow(res.rows[0] as Record<string, unknown>);
}

export async function insertMemoryFacts(
  pool: Pool,
  params: {
    memory_id: string;
    facts: Array<{
      subject: string;
      predicate: string;
      object: string;
      confidence: number;
      valid_from: string | null;
      valid_to: string | null;
    }>;
  },
  tx?: PoolClient
): Promise<number> {
  const q = db(pool, tx);
  let n = 0;
  for (const f of params.facts) {
    await q.query(
      `
      INSERT INTO memory_facts (
        memory_id, subject, predicate, object, confidence, is_current, valid_from, valid_to
      )
      VALUES ($1::uuid, $2, $3, $4, $5, true, $6::timestamptz, $7::timestamptz)
      `,
      [
        params.memory_id,
        f.subject,
        f.predicate,
        f.object,
        f.confidence,
        f.valid_from,
        f.valid_to
      ]
    );
    n++;
  }
  return n;
}

export async function listFactsByMemoryIds(
  pool: Pool,
  memory_ids: string[]
): Promise<MemoryFactRow[]> {
  if (memory_ids.length === 0) return [];
  const res = await pool.query(
    `
    SELECT id, memory_id, subject, predicate, object, confidence, is_current, valid_from, valid_to
    FROM memory_facts
    WHERE memory_id = ANY($1::uuid[])
      AND is_current = true
    `,
    [memory_ids]
  );
  return res.rows.map((r) => mapFactRow(r as Record<string, unknown>));
}

/**
 * All current facts in workspace that match any (subject, predicate) pair (for conflict detection).
 */
export async function listWorkspaceFactsForSubjectPredicates(
  pool: Pool,
  workspace_id: string,
  pairs: Array<{ subject: string; predicate: string }>
): Promise<MemoryFactRow[]> {
  if (pairs.length === 0) return [];
  const subjects = pairs.map((p) => p.subject);
  const predicates = pairs.map((p) => p.predicate);
  const res = await pool.query(
    `
    SELECT f.id, f.memory_id, f.subject, f.predicate, f.object, f.confidence,
           f.is_current, f.valid_from, f.valid_to
    FROM memory_facts f
    INNER JOIN memories m ON m.id = f.memory_id
    WHERE m.workspace_id = $1
      AND m.status = 'active'
      AND f.is_current = true
      AND (f.subject, f.predicate) IN (
        SELECT * FROM unnest($2::text[], $3::text[]) AS t(s, p)
      )
    `,
    [workspace_id, subjects, predicates]
  );
  return res.rows.map((r) => mapFactRow(r as Record<string, unknown>));
}
