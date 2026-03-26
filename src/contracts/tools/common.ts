import { z } from "zod";
import {
  MemoryStatusSchema,
  MemoryTypeSchema,
  ScopeLevelSchema,
  SourceTypeSchema
} from "../taxonomy.js";

export const IdSchema = z.string().min(1);

export const TagsSchema = z.array(z.string().min(1)).default([]);

export const TimeRangeSchema = z
  .object({
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional()
  })
  .refine(
    (v) => (v.from ? true : true) && (v.to ? true : true),
    "Invalid time range"
  );

export const MemoryRefSchema = z.object({
  id: IdSchema,
  scope_level: ScopeLevelSchema,
  workspace_id: IdSchema,
  project_id: IdSchema.nullable().default(null),
  agent_id: IdSchema.nullable().default(null),
  task_id: IdSchema.nullable().default(null),
  session_id: IdSchema.nullable().default(null),
  memory_type: MemoryTypeSchema,
  status: MemoryStatusSchema,
  title: z.string(),
  summary: z.string(),
  tags: TagsSchema,
  source_type: SourceTypeSchema,
  source_ref: z.string().nullable().default(null),
  scores: z
    .object({
      relevance: z.number().min(0).max(1),
      importance: z.number().min(0).max(1),
      confidence: z.number().min(0).max(1),
      recency: z.number().min(0).max(1),
      total: z.number()
    })
    .optional()
});

export type MemoryRef = z.infer<typeof MemoryRefSchema>;

export const FactSchema = z.object({
  memory_id: IdSchema.optional(),
  subject: z.string().min(1),
  predicate: z.string().min(1),
  object: z.string().min(1),
  confidence: z.number().min(0).max(1)
});

export const NextActionSchema = z.object({
  tool: z.enum(["remember", "recall", "get_context_pack", "forget_memory", "resolve_conflicts"]),
  reason: z.string().min(1),
  input_hint: z.record(z.unknown()).optional()
});

