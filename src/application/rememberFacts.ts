import type { OpContext } from "./opContext.js";
import {
  RememberFactsInputSchema,
  type RememberFactsToolResponse
} from "../contracts/tools/remember_facts.js";
import { assertScopeAllowed } from "../security/scope.js";
import { getMemoryByIdScoped, insertMemoryFacts } from "../persistence/memoryRepo.js";
import { insertAudit } from "../persistence/auditRepo.js";
import type { AppDeps } from "./deps.js";
import { isScopeViolation } from "./helpers.js";
import type { RememberFactsInput } from "../contracts/tools/remember_facts.js";
import type { MemoryRow } from "../persistence/types.js";

function memoryMatchesFactsScope(
  row: MemoryRow,
  input: RememberFactsInput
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

export async function rememberFacts(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<RememberFactsToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = RememberFactsInputSchema.parse(raw);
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

  if (!memoryMatchesFactsScope(existing, input)) {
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
        message: `Cannot add facts to memory in status ${existing.status}`
      },
      meta
    };
  }

  const n = await insertMemoryFacts(deps.pool, {
    memory_id: input.memory_id,
    facts: input.facts.map((f) => ({
      subject: f.subject,
      predicate: f.predicate,
      object: f.object,
      confidence: f.confidence ?? 0.5,
      valid_from: f.valid_from ?? null,
      valid_to: f.valid_to ?? null
    }))
  });

  await insertAudit(deps.pool, {
    request_id: ctx.request_id,
    action: "memory.facts.upsert",
    target_type: "memory",
    target_id: input.memory_id,
    actor: ctx.actor,
    payload_snapshot: { facts_written: n }
  });

  return {
    ok: true,
    data: {
      memory_id: input.memory_id,
      facts_written: n
    },
    warnings: [],
    error: null,
    meta
  };
}
