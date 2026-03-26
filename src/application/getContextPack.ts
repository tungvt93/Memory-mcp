import {
  GetContextPackInputSchema,
  type GetContextPackToolResponse
} from "../contracts/tools/get_context_pack.js";
import type { AppDeps } from "./deps.js";
import type { OpContext } from "./opContext.js";
import { recallMemories } from "./recallMemories.js";
import { textSummaryFromMemories } from "./helpers.js";
import type { MemoryRef } from "../contracts/tools/common.js";

function uniqWarnings(
  ws: Extract<GetContextPackToolResponse, { ok: true }>["warnings"]
): Extract<GetContextPackToolResponse, { ok: true }>["warnings"] {
  const seen = new Set<string>();
  const out: Extract<GetContextPackToolResponse, { ok: true }>["warnings"] =
    [];
  for (const w of ws) {
    const k = `${w.code}:${w.message}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(w);
  }
  return out;
}

export async function getContextPack(
  deps: AppDeps,
  ctx: OpContext,
  raw: unknown
): Promise<GetContextPackToolResponse> {
  const meta = { request_id: ctx.request_id };

  let input;
  try {
    input = GetContextPackInputSchema.parse(raw);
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

  const base = {
    query: input.task_description,
    scope_level: input.scope_level,
    workspace_id: input.workspace_id,
    project_id: input.project_id,
    agent_id: input.agent_id,
    task_id: input.task_id,
    session_id: input.session_id,
    top_k: input.top_k
  };

  const [semantic, procedural, episodic] = await Promise.all([
    recallMemories(deps, ctx, { ...base, memory_types: ["semantic"] }),
    recallMemories(deps, ctx, { ...base, memory_types: ["procedural"] }),
    recallMemories(deps, ctx, { ...base, memory_types: ["episodic"] })
  ]);

  const allWarnings = uniqWarnings([
    ...semantic.warnings,
    ...procedural.warnings,
    ...episodic.warnings
  ]);

  for (const r of [semantic, procedural, episodic]) {
    if (!r.ok) {
      return {
        ok: false,
        data: null,
        warnings: allWarnings,
        error: r.error,
        meta
      };
    }
  }

  const merged = new Map<string, MemoryRef>();
  for (const r of [semantic, procedural, episodic]) {
    if (!r.ok) continue;
    for (const m of r.data.memories) {
      const prev = merged.get(m.id);
      if (!prev) {
        merged.set(m.id, m);
        continue;
      }
      const pt = prev.scores?.total ?? 0;
      const nt = m.scores?.total ?? 0;
      if (nt >= pt) merged.set(m.id, m);
    }
  }

  const memories = [...merged.values()].sort(
    (a, b) => (b.scores?.total ?? 0) - (a.scores?.total ?? 0)
  );

  const top = memories.slice(0, input.top_k);
  const summary = textSummaryFromMemories(top);

  const coding_conventions = top
    .filter((m) => m.memory_type === "procedural")
    .map((m) => m.summary);
  const recent_decisions = top
    .filter((m) => m.memory_type === "episodic")
    .map((m) => `${m.title}: ${m.summary}`);
  const project_facts = top
    .filter((m) => m.memory_type === "semantic")
    .map((m) => ({
      subject: "memory",
      predicate: "summary",
      object: m.summary,
      confidence: Math.min(
        1,
        Math.max(0, m.scores?.confidence ?? 0.5)
      )
    }))
    .slice(0, 10);

  const open_blockers = top
    .filter((m) => m.tags.some((t) => /blocker/i.test(t)))
    .map((m) => m.summary);
  const related_history = top
    .filter((m) => m.memory_type === "episodic")
    .map((m) => m.summary);

  const sources = top.map((m) => ({
    memory_id: m.id,
    source_type: m.source_type,
    source_ref: m.source_ref ?? undefined,
    note: m.title
  }));

  const next_actions =
    top.length === 0
      ? [
          {
            tool: "remember" as const,
            reason: "No memories found for this task; consider saving key facts",
            input_hint: {
              workspace_id: input.workspace_id,
              project_id: input.project_id
            }
          }
        ]
      : [];

  return {
    ok: true,
    data: {
      summary,
      facts: [],
      memories: top,
      next_actions,
      project_facts,
      coding_conventions,
      recent_decisions,
      open_blockers,
      related_history,
      sources
    },
    warnings: allWarnings,
    error: null,
    meta
  };
}
