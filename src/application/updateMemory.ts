import type { OpContext } from "./opContext.js";
import {
  UpdateMemoryInputSchema,
  type UpdateMemoryToolResponse
} from "../contracts/tools/update_memory.js";
import { assertScopeAllowed } from "../security/scope.js";
import { redactOrReject } from "../security/redaction.js";
import { normalizeForDedupe, contentHash } from "../retrieval/dedupe/dedupe.js";
import {
  findActiveDuplicateByNormalizedContent,
  getMemoryByIdScoped,
  updateMemoryIfVersion,
  upsertMemoryEmbedding
} from "../persistence/memoryRepo.js";
import { upsertMemoryVector } from "../persistence/qdrant/vectorOps.js";
import { insertAudit } from "../persistence/auditRepo.js";
import type { AppDeps } from "./deps.js";
import { deriveTitle, isScopeViolation, makeSummary } from "./helpers.js";
import type { MemoryRow } from "../persistence/types.js";
import type { UpdateMemoryInput } from "../contracts/tools/update_memory.js";

function memoryMatchesUpdateScope(
  row: MemoryRow,
  input: UpdateMemoryInput
): boolean {
  if (row.scope_level !== input.scope_level) return false;
  if (row.workspace_id !== input.workspace_id) return false;
  const eq = (a: string | null, b: string | null | undefined) =>
    a === (b ?? null);
  if (!eq(row.project_id, input.project_id ?? null)) return false;
  if (!eq(row.agent_id, input.agent_id ?? null)) return false;
  if (!eq(row.task_id, input.task_id ?? null)) return false;
  if (!eq(row.session_id, input.session_id ?? null)) return false;
  return true;
}

export async function updateMemory(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<UpdateMemoryToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = UpdateMemoryInputSchema.parse(raw);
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

  const existing = await getMemoryByIdScoped(deps.pool, input.memory_id, {
    workspace_id: input.workspace_id,
    project_id: input.project_id ?? null
  });

  if (!existing) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "NOT_FOUND",
        message: "Memory not found for this workspace/project scope"
      },
      meta
    };
  }

  if (!memoryMatchesUpdateScope(existing, input)) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "SCOPE_VIOLATION",
        message: "Memory scope fields do not match request"
      },
      meta
    };
  }

  if (existing.status !== "active") {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "INVALID_INPUT",
        message: `Cannot update memory in status ${existing.status}`
      },
      meta
    };
  }

  if (existing.version !== input.expected_version) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "VERSION_CONFLICT",
        message: "expected_version does not match current memory version",
        details: { current_version: existing.version }
      },
      meta
    };
  }

  let content = existing.content;
  let summary = existing.summary;
  if (input.content !== undefined) {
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
    content = redacted.content;
    summary =
      input.summary !== undefined
        ? input.summary
        : makeSummary(content);
  } else if (input.summary !== undefined) {
    const redacted = redactOrReject(input.summary);
    if (redacted.action === "reject") {
      return {
        ok: false,
        data: null,
        warnings: [],
        error: { code: "INVALID_INPUT", message: redacted.reason },
        meta
      };
    }
    summary = redacted.content;
  }

  const repoPatch: import("../persistence/memoryRepo.js").UpdateMemoryPatch =
    {};

  if (input.content !== undefined) {
    repoPatch.content = content;
    repoPatch.summary = summary;
    repoPatch.title = input.title ?? deriveTitle(content);
  } else {
    if (input.title !== undefined) repoPatch.title = input.title;
    if (input.summary !== undefined) repoPatch.summary = summary;
  }

  if (input.tags !== undefined) repoPatch.tags = input.tags;
  if (input.importance_score !== undefined)
    repoPatch.importance_score = input.importance_score;
  if (input.confidence_score !== undefined)
    repoPatch.confidence_score = input.confidence_score;
  if (input.expires_at !== undefined) repoPatch.expires_at = input.expires_at;
  if (input.memory_type !== undefined) repoPatch.memory_type = input.memory_type;

  const hasPatch = Object.keys(repoPatch).length > 0;
  if (!hasPatch) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "INVALID_INPUT",
        message: "At least one field to update is required"
      },
      meta
    };
  }

  const warnings: Extract<UpdateMemoryToolResponse, { ok: true }>["warnings"] =
    [];

  if (input.content !== undefined) {
    const normalized = normalizeForDedupe(content);
    const dupId = await findActiveDuplicateByNormalizedContent(deps.pool, {
      workspace_id: input.workspace_id,
      scope_level: input.scope_level,
      project_id: input.project_id ?? null,
      agent_id: input.agent_id ?? null,
      task_id: input.task_id ?? null,
      session_id: input.session_id ?? null,
      normalized_content: normalized,
      exclude_memory_id: input.memory_id
    });
    if (dupId) {
      warnings.push({
        code: "POSSIBLE_DUPLICATE_AFTER_UPDATE",
        message:
          "Updated content matches another active memory in this scope",
        details: { duplicate_memory_id: dupId }
      });
    }
  }

  const client = await deps.pool.connect();
  let updatedRow: MemoryRow;
  try {
    await client.query("BEGIN");
    const row = await updateMemoryIfVersion(
      deps.pool,
      {
        memory_id: input.memory_id,
        workspace_id: input.workspace_id,
        expected_version: input.expected_version,
        patch: repoPatch,
        updated_by: ctx.actor
      },
      client
    );

    if (!row) {
      await client.query("ROLLBACK");
      return {
        ok: false,
        data: null,
        warnings: [],
        error: {
          code: "VERSION_CONFLICT",
          message: "Memory was modified concurrently; retry with current version"
        },
        meta
      };
    }

    updatedRow = row;

    await insertAudit(
      deps.pool,
      {
        request_id: ctx.request_id,
        action: "memory.update",
        target_type: "memory",
        target_id: input.memory_id,
        actor: ctx.actor,
        payload_snapshot: {
          version_before: input.expected_version,
          version_after: row.version,
          patch_keys: Object.keys(repoPatch),
          content_fingerprint:
            repoPatch.content !== undefined
              ? contentHash(normalizeForDedupe(content))
              : undefined
        }
      },
      client
    );

    await upsertMemoryEmbedding(
      deps.pool,
      {
        memory_id: input.memory_id,
        embedding_model: deps.embedder.name,
        embedding_version: "1",
        embedding_dimension: deps.embedder.dimension,
        qdrant_point_id: input.memory_id,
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
    const { vector } = await deps.embedder.embed(updatedRow.summary);
    await upsertMemoryVector(
      deps.qdrant,
      deps.collection,
      input.memory_id,
      vector,
      {
        memory_id: input.memory_id,
        workspace_id: input.workspace_id,
        project_id: updatedRow.project_id,
        agent_id: updatedRow.agent_id,
        task_id: updatedRow.task_id,
        session_id: updatedRow.session_id,
        scope_level: updatedRow.scope_level,
        memory_type: updatedRow.memory_type,
        status: updatedRow.status
      }
    );
    await upsertMemoryEmbedding(deps.pool, {
      memory_id: input.memory_id,
      embedding_model: deps.embedder.name,
      embedding_version: "1",
      embedding_dimension: deps.embedder.dimension,
      qdrant_point_id: input.memory_id,
      index_status: "indexed",
      last_indexed_at: new Date().toISOString(),
      index_error: null
    });
  } catch (e) {
    vectorIndexStatus = "failed";
    await upsertMemoryEmbedding(deps.pool, {
      memory_id: input.memory_id,
      embedding_model: deps.embedder.name,
      embedding_version: "1",
      embedding_dimension: deps.embedder.dimension,
      qdrant_point_id: input.memory_id,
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
      memory_id: input.memory_id,
      version: updatedRow.version,
      vector_index_status: vectorIndexStatus
    },
    warnings,
    error: null,
    meta
  };
}
