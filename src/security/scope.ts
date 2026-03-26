import { z } from "zod";
import { ScopeLevelSchema } from "../contracts/taxonomy.js";

export const ScopeContextSchema = z.object({
  scope_level: ScopeLevelSchema,
  workspace_id: z.string().min(1),
  project_id: z.string().min(1).optional(),
  agent_id: z.string().min(1).optional(),
  task_id: z.string().min(1).optional(),
  session_id: z.string().min(1).optional()
});
export type ScopeContext = z.infer<typeof ScopeContextSchema>;

export type ScopeViolation = {
  code: "SCOPE_VIOLATION";
  message: string;
  details?: Record<string, unknown>;
};

function violation(message: string, details?: Record<string, unknown>): ScopeViolation {
  return { code: "SCOPE_VIOLATION", message, details };
}

/**
 * Enforce that provided IDs are consistent with `scope_level`.
 * Local-first rule: `workspace_id` is always required.
 */
export function assertScopeAllowed(ctx: ScopeContext): void {
  // workspace_id is always required by schema
  const { scope_level, project_id, agent_id, task_id, session_id } = ctx;

  if (scope_level === "global") {
    if (project_id || agent_id || task_id || session_id) {
      throw violation("global scope must not include project/agent/task/session ids", {
        project_id,
        agent_id,
        task_id,
        session_id
      });
    }
    return;
  }

  if (scope_level === "workspace") {
    if (project_id || agent_id || task_id || session_id) {
      throw violation("workspace scope must not include project/agent/task/session ids", {
        project_id,
        agent_id,
        task_id,
        session_id
      });
    }
    return;
  }

  if (scope_level === "project") {
    if (!project_id) {
      throw violation("project scope requires project_id");
    }
    if (agent_id || task_id || session_id) {
      throw violation("project scope must not include agent/task/session ids", {
        agent_id,
        task_id,
        session_id
      });
    }
    return;
  }

  if (scope_level === "agent") {
    if (!project_id || !agent_id) {
      throw violation("agent scope requires project_id and agent_id", { project_id, agent_id });
    }
    if (task_id || session_id) {
      throw violation("agent scope must not include task/session ids", { task_id, session_id });
    }
    return;
  }

  if (scope_level === "task") {
    if (!project_id || !task_id) {
      throw violation("task scope requires project_id and task_id", { project_id, task_id });
    }
    if (session_id) {
      throw violation("task scope must not include session_id", { session_id });
    }
    return;
  }

  if (scope_level === "session") {
    if (!project_id || !session_id) {
      throw violation("session scope requires project_id and session_id", {
        project_id,
        session_id
      });
    }
    return;
  }

  // Exhaustive guard (should be unreachable due to zod enum)
  // eslint-disable-next-line @typescript-eslint/restrict-template-expressions
  throw violation(`unsupported scope_level: ${scope_level}`);
}

