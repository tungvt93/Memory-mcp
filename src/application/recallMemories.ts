import {
  RecallInputSchema,
  type RecallToolResponse
} from "../contracts/tools/recall.js";
import type { MemoryRow } from "../persistence/types.js";
import {
  getMemoriesByIds,
  listFactsByMemoryIds,
  listWorkspaceFactsForSubjectPredicates,
  searchMemoriesDegraded,
  touchLastAccessedAt
} from "../persistence/memoryRepo.js";
import { detectFactConflicts } from "../retrieval/conflict/factConflicts.js";
import { searchSimilarMemories } from "../persistence/qdrant/vectorOps.js";
import type { AppDeps } from "./deps.js";
import type { OpContext } from "./opContext.js";
import {
  isScopeViolation,
  matchesRecallScope,
  memoryIsReadableForRecall,
  relevanceFromVectorScore,
  scoreRowForRecall,
  textSummaryFromMemories,
  tokenizeQuery
} from "./helpers.js";
import { assertScopeAllowed } from "../security/scope.js";
import { DEFAULT_WEIGHTS } from "../retrieval/scoring/scorer.js";

export async function recallMemories(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<RecallToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = RecallInputSchema.parse(raw);
  } catch (e) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "INVALID_INPUT",
        message: e instanceof Error ? e.message : "Invalid input"
      },
      meta
    };
  }

  if (input.scope_level !== undefined) {
    try {
      assertScopeAllowed({
        scope_level: input.scope_level,
        workspace_id: input.workspace_id,
        project_id: input.project_id,
        agent_id: input.agent_id,
        task_id: input.task_id,
        session_id: input.session_id
      });
    } catch (e: unknown) {
      if (isScopeViolation(e)) {
        return {
          ok: false,
          data: null,
          warnings: [],
          error: {
            code: "SCOPE_VIOLATION",
            message: e.message,
            details: e.details
          },
          meta
        };
      }
      throw e;
    }
  }

  const warnings: Extract<RecallToolResponse, { ok: true }>["warnings"] = [];
  const vecScoreMap = new Map<string, number>();
  let memoriesRows: MemoryRow[] = [];
  let embeddingFailed = false;
  let vectorFailed = false;

  try {
    const { vector } = await deps.embedder.embed(input.query);
    try {
      const hits = await searchSimilarMemories(
        deps.qdrant,
        deps.collection,
        vector,
        input.workspace_id,
        Math.min(input.top_k * 8, 48)
      );
      for (const h of hits) {
        vecScoreMap.set(h.id, h.score);
      }
      const ids = hits.map((h) => h.id);
      if (ids.length > 0) {
        const loaded = await getMemoriesByIds(deps.pool, ids, input.workspace_id);
        const filtered = loaded
          .filter((r) => matchesRecallScope(r, input))
          .filter((r) => memoryIsReadableForRecall(r));
        const score = (id: string) => vecScoreMap.get(id) ?? 0;
        filtered.sort((a, b) => score(b.id) - score(a.id));
        memoriesRows = filtered;
      }
    } catch {
      vectorFailed = true;
    }
  } catch {
    embeddingFailed = true;
  }

  const needDegraded =
    embeddingFailed || vectorFailed || memoriesRows.length === 0;

  if (embeddingFailed) {
    warnings.push({
      code: "EMBEDDING_UNAVAILABLE",
      message: "Embedding provider failed; using metadata fallback"
    });
  } else if (vectorFailed) {
    warnings.push({
      code: "VECTOR_SEARCH_UNAVAILABLE",
      message: "Vector search failed; using metadata fallback"
    });
  }

  if (needDegraded) {
    if (!embeddingFailed && !vectorFailed && memoriesRows.length === 0) {
      warnings.push({
        code: "DEGRADED_RETRIEVAL_MODE",
        message:
          "No vector matches matched scope filters; using metadata fallback"
      });
    } else if (embeddingFailed || vectorFailed) {
      warnings.push({
        code: "DEGRADED_RETRIEVAL_MODE",
        message: "Using metadata fallback for retrieval"
      });
    }

    const terms = tokenizeQuery(input.query);
    const degraded = await searchMemoriesDegraded(deps.pool, {
      workspace_id: input.workspace_id,
      project_id: input.project_id,
      agent_id: input.agent_id,
      task_id: input.task_id,
      session_id: input.session_id,
      memory_types: input.memory_types,
      tags: input.tags,
      min_confidence: input.min_confidence,
      query_terms: terms.length > 0 ? terms : undefined,
      time_range: input.time_range,
      limit: input.top_k
    });
    memoriesRows = degraded
      .filter((r) => matchesRecallScope(r, input))
      .filter((r) => memoryIsReadableForRecall(r));
    vecScoreMap.clear();
  }

  const scored = memoriesRows.map((row) => {
    const rawScore = vecScoreMap.get(row.id);
    const rel =
      rawScore !== undefined ? relevanceFromVectorScore(rawScore) : null;
    return scoreRowForRecall(row, rel);
  });

  scored.sort((a, b) => b.total - a.total);
  const top = scored.slice(0, input.top_k);

  if (top.length > 0) {
    await touchLastAccessedAt(deps.pool, top.map((t) => t.ref.id));
  }

  const memories = top.map((t) => t.ref);
  const summary = textSummaryFromMemories(memories);

  const topIds = top.map((t) => t.ref.id);
  const factRows = await listFactsByMemoryIds(deps.pool, topIds);
  const facts = factRows.map((f) => ({
    memory_id: f.memory_id,
    subject: f.subject,
    predicate: f.predicate,
    object: f.object,
    confidence: f.confidence
  }));

  const seenPairs = new Set<string>();
  const subjectPredicates: Array<{ subject: string; predicate: string }> = [];
  for (const f of factRows) {
    const pk = `${f.subject}\0${f.predicate}`;
    if (seenPairs.has(pk)) continue;
    seenPairs.add(pk);
    subjectPredicates.push({ subject: f.subject, predicate: f.predicate });
  }

  if (subjectPredicates.length > 0) {
    const wsFacts = await listWorkspaceFactsForSubjectPredicates(
      deps.pool,
      input.workspace_id,
      subjectPredicates
    );
    const cw = detectFactConflicts(
      wsFacts.map((f) => ({
        id: f.id,
        memory_id: f.memory_id,
        subject: f.subject,
        predicate: f.predicate,
        object: f.object,
        is_current: f.is_current,
        valid_from: f.valid_from,
        valid_to: f.valid_to
      }))
    );
    if (cw) warnings.push(cw);
  }

  return {
    ok: true,
    data: {
      summary,
      facts,
      memories,
      score_breakdown: {
        weights: DEFAULT_WEIGHTS,
        notes:
          needDegraded && vecScoreMap.size === 0
            ? ["ranking_used_metadata_fallback"]
            : ["ranking_used_vector_similarity_when_available"]
      }
    },
    warnings,
    error: null,
    meta
  };
}
