import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import {
  MemoryTypeSchema,
  ScopeLevelSchema,
  SourceTypeSchema
} from "../taxonomy.js";
import { IdSchema, TagsSchema } from "./common.js";

export const RememberInputSchema = z.object({
  content: z.string().min(1),
  scope_level: ScopeLevelSchema,
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  agent_id: IdSchema.optional(),
  task_id: IdSchema.optional(),
  session_id: IdSchema.optional(),
  memory_type: MemoryTypeSchema,
  title: z.string().min(1).optional(),
  tags: TagsSchema.optional(),
  source_type: SourceTypeSchema,
  source_ref: z.string().optional(),
  importance: z.number().min(0).max(1).optional(),
  confidence: z.number().min(0).max(1).optional(),
  ttl: z.number().int().positive().optional()
});
export type RememberInput = z.infer<typeof RememberInputSchema>;

export const RememberDataSchema = z.object({
  memory_id: IdSchema,
  status: z.enum(["active", "archived", "deleted", "expired"]),
  normalized_summary: z.string().min(1),
  fact_count: z.number().int().min(0),
  dedupe_status: z.enum(["unique", "exact_duplicate", "possible_duplicate"]),
  vector_index_status: z.enum(["indexed", "pending", "failed"])
});

export const RememberResponseSchema = okEnvelope(RememberDataSchema);
export type RememberResponse = z.infer<typeof RememberResponseSchema>;

export const RememberToolResponseSchema = z.union([
  RememberResponseSchema,
  errEnvelope()
]);
export type RememberToolResponse = z.infer<typeof RememberToolResponseSchema>;

