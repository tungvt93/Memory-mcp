import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import { MemoryTypeSchema, ScopeLevelSchema } from "../taxonomy.js";
import { IdSchema, TagsSchema } from "./common.js";

export const UpdateMemoryInputSchema = z.object({
  memory_id: IdSchema,
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  expected_version: z.number().int().min(1),
  scope_level: ScopeLevelSchema,
  agent_id: IdSchema.optional(),
  task_id: IdSchema.optional(),
  session_id: IdSchema.optional(),
  title: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  summary: z.string().min(1).optional(),
  tags: TagsSchema.optional(),
  importance_score: z.number().min(0).max(1).optional(),
  confidence_score: z.number().min(0).max(1).optional(),
  expires_at: z.string().datetime().nullable().optional(),
  memory_type: MemoryTypeSchema.optional()
});
export type UpdateMemoryInput = z.infer<typeof UpdateMemoryInputSchema>;

export const UpdateMemoryDataSchema = z.object({
  memory_id: IdSchema,
  version: z.number().int().min(1),
  vector_index_status: z.enum(["indexed", "pending", "failed"])
});

export const UpdateMemoryResponseSchema = okEnvelope(UpdateMemoryDataSchema);
export type UpdateMemoryResponse = z.infer<typeof UpdateMemoryResponseSchema>;

export const UpdateMemoryToolResponseSchema = z.union([
  UpdateMemoryResponseSchema,
  errEnvelope()
]);
export type UpdateMemoryToolResponse = z.infer<
  typeof UpdateMemoryToolResponseSchema
>;
