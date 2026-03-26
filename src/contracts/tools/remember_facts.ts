import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import { ScopeLevelSchema } from "../taxonomy.js";
import { IdSchema } from "./common.js";

const FactInputSchema = z.object({
  subject: z.string().min(1),
  predicate: z.string().min(1),
  object: z.string().min(1),
  confidence: z.number().min(0).max(1).optional(),
  valid_from: z.string().datetime().optional(),
  valid_to: z.string().datetime().optional()
});

export const RememberFactsInputSchema = z.object({
  memory_id: IdSchema,
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  scope_level: ScopeLevelSchema,
  agent_id: IdSchema.optional(),
  task_id: IdSchema.optional(),
  session_id: IdSchema.optional(),
  facts: z.array(FactInputSchema).min(1)
});
export type RememberFactsInput = z.infer<typeof RememberFactsInputSchema>;

export const RememberFactsDataSchema = z.object({
  memory_id: IdSchema,
  facts_written: z.number().int().min(0)
});

export const RememberFactsResponseSchema = okEnvelope(RememberFactsDataSchema);
export type RememberFactsResponse = z.infer<typeof RememberFactsResponseSchema>;

export const RememberFactsToolResponseSchema = z.union([
  RememberFactsResponseSchema,
  errEnvelope()
]);
export type RememberFactsToolResponse = z.infer<
  typeof RememberFactsToolResponseSchema
>;
