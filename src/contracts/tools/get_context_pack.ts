import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import { ScopeLevelSchema } from "../taxonomy.js";
import {
  FactSchema,
  IdSchema,
  MemoryRefSchema,
  NextActionSchema
} from "./common.js";

export const GetContextPackInputSchema = z.object({
  task_description: z.string().min(1),
  scope_level: ScopeLevelSchema.optional(),
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  agent_role: z.string().optional(),
  agent_id: IdSchema.optional(),
  task_id: IdSchema.optional(),
  session_id: IdSchema.optional(),
  top_k: z.number().int().min(1).max(50).default(10)
});
export type GetContextPackInput = z.infer<typeof GetContextPackInputSchema>;

export const ContextSourceSchema = z.object({
  memory_id: IdSchema.optional(),
  source_type: z.string().optional(),
  source_ref: z.string().optional(),
  note: z.string().optional()
});

export const GetContextPackDataSchema = z.object({
  // canonical minimum shape (acceptance criteria)
  summary: z.string(),
  facts: z.array(FactSchema).default([]),
  memories: z.array(MemoryRefSchema).default([]),

  // forward-compatible extras (always present, can be empty)
  next_actions: z.array(NextActionSchema).default([]),

  project_facts: z.array(FactSchema).default([]),
  coding_conventions: z.array(z.string()).default([]),
  recent_decisions: z.array(z.string()).default([]),
  open_blockers: z.array(z.string()).default([]),
  related_history: z.array(z.string()).default([]),
  sources: z.array(ContextSourceSchema).default([])
});

export const GetContextPackResponseSchema = okEnvelope(GetContextPackDataSchema);
export type GetContextPackResponse = z.infer<typeof GetContextPackResponseSchema>;

export const GetContextPackToolResponseSchema = z.union([
  GetContextPackResponseSchema,
  errEnvelope()
]);
export type GetContextPackToolResponse = z.infer<
  typeof GetContextPackToolResponseSchema
>;

