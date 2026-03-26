import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import { MemoryTypeSchema, ScopeLevelSchema } from "../taxonomy.js";
import {
  FactSchema,
  IdSchema,
  MemoryRefSchema,
  TagsSchema,
  TimeRangeSchema
} from "./common.js";

export const RecallInputSchema = z.object({
  query: z.string().min(1),
  scope_level: ScopeLevelSchema.optional(),
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  agent_id: IdSchema.optional(),
  task_id: IdSchema.optional(),
  session_id: IdSchema.optional(),
  memory_types: z.array(MemoryTypeSchema).optional(),
  tags: TagsSchema.optional(),
  top_k: z.number().int().min(1).max(50).default(10),
  min_confidence: z.number().min(0).max(1).optional(),
  time_range: TimeRangeSchema.optional()
});
export type RecallInput = z.infer<typeof RecallInputSchema>;

export const ScoreBreakdownSchema = z.object({
  weights: z.object({
    relevance: z.number(),
    importance: z.number(),
    confidence: z.number(),
    recency: z.number()
  }),
  notes: z.array(z.string()).default([])
});

export const RecallDataSchema = z.object({
  summary: z.string(),
  facts: z.array(FactSchema).default([]),
  memories: z.array(MemoryRefSchema).default([]),
  score_breakdown: ScoreBreakdownSchema.optional()
});

export const RecallResponseSchema = okEnvelope(RecallDataSchema);
export type RecallResponse = z.infer<typeof RecallResponseSchema>;

export const RecallToolResponseSchema = z.union([
  RecallResponseSchema,
  errEnvelope()
]);
export type RecallToolResponse = z.infer<typeof RecallToolResponseSchema>;

