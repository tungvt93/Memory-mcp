import {
  ForgetMemoryInputSchema,
  type ForgetMemoryToolResponse
} from "../contracts/tools/forget_memory.js";
import {
  getMemoryByIdScoped,
  updateMemoryStatusForget
} from "../persistence/memoryRepo.js";
import { deleteMemoryVector } from "../persistence/qdrant/vectorOps.js";
import { insertAudit } from "../persistence/auditRepo.js";
import type { AppDeps } from "./deps.js";
import type { OpContext } from "./opContext.js";

export async function forgetMemory(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<ForgetMemoryToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = ForgetMemoryInputSchema.parse(raw);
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

  const updated = await updateMemoryStatusForget(deps.pool, {
    memory_id: input.memory_id,
    workspace_id: input.workspace_id,
    project_id: input.project_id ?? null,
    mode: input.mode,
    updated_by: ctx.actor,
    reason: input.reason
  });

  if (!updated) {
    return {
      ok: false,
      data: null,
      warnings: [],
      error: {
        code: "NOT_FOUND",
        message: "Memory could not be updated"
      },
      meta
    };
  }

  await insertAudit(deps.pool, {
    request_id: ctx.request_id,
    action: `forget_${input.mode}`,
    target_type: "memory",
    target_id: input.memory_id,
    actor: ctx.actor,
    payload_snapshot: {
      mode: input.mode,
      reason: input.reason ?? null,
      previous_status: existing.status
    }
  });

  const warnings: Extract<ForgetMemoryToolResponse, { ok: true }>["warnings"] =
    [];
  try {
    await deleteMemoryVector(deps.qdrant, deps.collection, input.memory_id);
  } catch (e) {
    warnings.push({
      code: "VECTOR_SEARCH_UNAVAILABLE",
      message: "Could not remove vector index entry",
      details: { error: e instanceof Error ? e.message : String(e) }
    });
  }

  return {
    ok: true,
    data: {
      memory_id: input.memory_id,
      new_status: updated.status as "archived" | "deleted" | "expired",
      effective_at: new Date(updated.updated_at).toISOString()
    },
    warnings,
    error: null,
    meta
  };
}
