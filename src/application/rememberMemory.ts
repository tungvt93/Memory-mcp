import type { OpContext } from "./opContext.js";
import {
  RememberInputSchema,
  type RememberToolResponse
} from "../contracts/tools/remember.js";
import { assertScopeAllowed } from "../security/scope.js";
import { redactOrReject } from "../security/redaction.js";
import { normalizeForDedupe, contentHash } from "../retrieval/dedupe/dedupe.js";
import {
  insertMemory,
  findActiveDuplicateByNormalizedContent,
  upsertMemoryEmbedding
} from "../persistence/memoryRepo.js";
import { upsertMemoryVector } from "../persistence/qdrant/vectorOps.js";
import { insertAudit } from "../persistence/auditRepo.js";
import type { AppDeps } from "./deps.js";
import { deriveTitle, isScopeViolation, makeSummary } from "./helpers.js";

export async function rememberMemory(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<RememberToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = RememberInputSchema.parse(raw);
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
        error: { code: "SCOPE_VIOLATION", message: e.message, details: e.details },
        meta
      };
    }
    throw e;
  }

  const redacted = redactOrReject(input.content);
  if (redacted.action === "reject") {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: { code: "INVALID_INPUT", message: redacted.reason },
      meta
    };
  }

  const content = redacted.content;
  const normalized = normalizeForDedupe(content);
  const dupId = await findActiveDuplicateByNormalizedContent(deps.pool, {
    workspace_id: input.workspace_id,
    scope_level: input.scope_level,
    project_id: input.project_id ?? null,
    agent_id: input.agent_id ?? null,
    task_id: input.task_id ?? null,
    session_id: input.session_id ?? null,
    normalized_content: normalized
  });

  if (dupId) {
    return {
      ok: true,
      data: {
        memory_id: dupId,
        status: "active",
        normalized_summary: makeSummary(content),
        fact_count: 0,
        dedupe_status: "exact_duplicate",
        vector_index_status: "indexed"
      },
      warnings: [],
      error: null,
      meta
    };
  }

  const title = input.title?.trim() || deriveTitle(content);
  const summary = makeSummary(content);
  const importance = input.importance ?? 0.5;
  const confidence = input.confidence ?? 0.5;

  const warnings: Extract<RememberToolResponse, { ok: true }>["warnings"] = [];

  const client = await deps.pool.connect();
  let memoryId: string;
  try {
    await client.query("BEGIN");
    memoryId = await insertMemory(
      deps.pool,
      {
        scope_level: input.scope_level,
        workspace_id: input.workspace_id,
        project_id: input.project_id ?? null,
        agent_id: input.agent_id ?? null,
        task_id: input.task_id ?? null,
        session_id: input.session_id ?? null,
        memory_type: input.memory_type,
        title,
        content,
        summary,
        importance_score: importance,
        confidence_score: confidence,
        source_type: input.source_type,
        source_ref: input.source_ref ?? null,
        tags: input.tags ?? [],
        expires_at: null,
        created_by: ctx.actor,
        updated_by: ctx.actor
      },
      client
    );

    await insertAudit(
      deps.pool,
      {
        request_id: ctx.request_id,
        action: "create",
        target_type: "memory",
        target_id: memoryId,
        actor: ctx.actor,
        payload_snapshot: {
          scope_level: input.scope_level,
          memory_type: input.memory_type,
          content_fingerprint: contentHash(normalized)
        }
      },
      client
    );

    await upsertMemoryEmbedding(
      deps.pool,
      {
        memory_id: memoryId,
        embedding_model: deps.embedder.name,
        embedding_version: "1",
        embedding_dimension: deps.embedder.dimension,
        qdrant_point_id: memoryId,
        index_status: "pending",
        last_indexed_at: null,
        index_error: null
      },
      client
    );

    await client.query("COMMIT");
  } catch (e) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // ignore
    }
    throw e;
  } finally {
    client.release();
  }

  let vectorIndexStatus: "indexed" | "pending" | "failed" = "indexed";
  try {
    const { vector } = await deps.embedder.embed(summary);
    await upsertMemoryVector(
      deps.qdrant,
      deps.collection,
      memoryId,
      vector,
      {
        memory_id: memoryId,
        workspace_id: input.workspace_id,
        project_id: input.project_id ?? null,
        agent_id: input.agent_id ?? null,
        task_id: input.task_id ?? null,
        session_id: input.session_id ?? null,
        scope_level: input.scope_level,
        memory_type: input.memory_type,
        status: "active"
      }
    );
    await upsertMemoryEmbedding(deps.pool, {
      memory_id: memoryId,
      embedding_model: deps.embedder.name,
      embedding_version: "1",
      embedding_dimension: deps.embedder.dimension,
      qdrant_point_id: memoryId,
      index_status: "indexed",
      last_indexed_at: new Date().toISOString(),
      index_error: null
    });
  } catch (e) {
    vectorIndexStatus = "failed";
    await upsertMemoryEmbedding(deps.pool, {
      memory_id: memoryId,
      embedding_model: deps.embedder.name,
      embedding_version: "1",
      embedding_dimension: deps.embedder.dimension,
      qdrant_point_id: memoryId,
      index_status: "failed",
      last_indexed_at: null,
      index_error: e instanceof Error ? e.message : String(e)
    });
    warnings.push({
      code: "METADATA_SAVED_BUT_VECTOR_INDEX_FAILED",
      message: "Metadata saved but vector indexing failed",
      details: { error: e instanceof Error ? e.message : String(e) }
    });
  }

  return {
    ok: true,
    data: {
      memory_id: memoryId,
      status: "active",
      normalized_summary: summary,
      fact_count: 0,
      dedupe_status: "unique",
      vector_index_status: vectorIndexStatus
    },
    warnings,
    error: null,
    meta
  };
}
