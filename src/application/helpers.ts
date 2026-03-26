import type { RecallInput } from "../contracts/tools/recall.js";
import type { MemoryRow } from "../persistence/types.js";
import { scoreMemory, DEFAULT_WEIGHTS } from "../retrieval/scoring/scorer.js";
import type { MemoryRef } from "../contracts/tools/common.js";

export function isScopeViolation(
  e: unknown
): e is { code: "SCOPE_VIOLATION"; message: string; details?: Record<string, unknown> } {
  return (
    typeof e === "object" &&
    e !== null &&
    "code" in e &&
    (e as { code: string }).code === "SCOPE_VIOLATION" &&
    "message" in e
  );
}

export function recencyFromUpdatedAt(iso: string): number {
  const ms = Date.now() - new Date(iso).getTime();
  const hours = ms / 3600000;
  return Math.max(0, 1 - Math.min(1, hours / (24 * 14)));
}

export function relevanceFromVectorScore(score: number): number {
  if (!Number.isFinite(score)) return 0;
  return Math.max(0, Math.min(1, score));
}

export function tokenizeQuery(query: string): string[] {
  return query
    .trim()
    .toLowerCase()
    .split(/[^a-z0-9._/-]+/gi)
    .filter((t) => t.length >= 2)
    .slice(0, 12);
}

export function makeSummary(text: string, maxLen = 480): string {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length <= maxLen) return t;
  return `${t.slice(0, maxLen - 1)}…`;
}

export function deriveTitle(content: string): string {
  const line = content.trim().split(/\r?\n/)[0]?.trim() ?? "";
  if (line.length <= 120) return line || "memory";
  return `${line.slice(0, 117)}…`;
}

/**
 * Project filter: include workspace/global memories (project_id null) and memories for the requested project.
 */
export function matchesRecallScope(row: MemoryRow, input: RecallInput): boolean {
  if (input.project_id !== undefined && input.project_id !== null) {
    if (
      row.project_id !== null &&
      row.project_id !== input.project_id
    ) {
      return false;
    }
  }

  if (input.agent_id !== undefined && input.agent_id !== null) {
    if (row.agent_id !== null && row.agent_id !== input.agent_id) {
      return false;
    }
  }

  if (input.task_id !== undefined && input.task_id !== null) {
    if (row.task_id !== null && row.task_id !== input.task_id) {
      return false;
    }
  }

  if (input.session_id !== undefined && input.session_id !== null) {
    if (row.session_id !== null && row.session_id !== input.session_id) {
      return false;
    }
  }

  if (input.scope_level !== undefined) {
    if (row.scope_level !== input.scope_level) return false;
  }

  if (input.memory_types && input.memory_types.length > 0) {
    if (!input.memory_types.includes(row.memory_type)) return false;
  }

  if (input.tags && input.tags.length > 0) {
    const set = new Set(row.tags.map((t) => t.toLowerCase()));
    for (const t of input.tags) {
      if (!set.has(t.toLowerCase())) return false;
    }
  }

  if (typeof input.min_confidence === "number") {
    if (row.confidence_score < input.min_confidence) return false;
  }

  return true;
}

/** Active memory not past expires_at (UTC). */
export function memoryIsReadableForRecall(
  row: MemoryRow,
  now: Date = new Date()
): boolean {
  if (row.status !== "active") return false;
  if (row.expires_at == null) return true;
  return new Date(row.expires_at).getTime() > now.getTime();
}

export function rowToMemoryRef(row: MemoryRow, scores?: MemoryRef["scores"]): MemoryRef {
  return {
    id: row.id,
    scope_level: row.scope_level,
    workspace_id: row.workspace_id,
    project_id: row.project_id,
    agent_id: row.agent_id,
    task_id: row.task_id,
    session_id: row.session_id,
    memory_type: row.memory_type,
    status: row.status,
    title: row.title,
    summary: row.summary,
    tags: row.tags,
    source_type: row.source_type,
    source_ref: row.source_ref,
    scores
  };
}

export function scoreRowForRecall(
  row: MemoryRow,
  vectorRelevance: number | null
): { ref: MemoryRef; total: number } {
  const relevance =
    vectorRelevance !== null
      ? vectorRelevance
      : relevanceFromVectorScore(0.35);
  const scored = scoreMemory(
    {
      relevance,
      importance: row.importance_score,
      confidence: row.confidence_score,
      recency: recencyFromUpdatedAt(row.updated_at)
    },
    DEFAULT_WEIGHTS
  );
  const ref = rowToMemoryRef(row, {
    relevance: scored.relevance,
    importance: scored.importance,
    confidence: scored.confidence,
    recency: scored.recency,
    total: scored.total
  });
  return { ref, total: scored.total };
}

export function textSummaryFromMemories(memories: MemoryRef[], maxItems = 5): string {
  if (memories.length === 0) return "";
  const parts = memories.slice(0, maxItems).map((m) => `- ${m.title}: ${m.summary}`);
  return parts.join("\n");
}
