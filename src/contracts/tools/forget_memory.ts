import { z } from "zod";
import { errEnvelope, okEnvelope } from "../envelope.js";
import { ForgetModeSchema } from "../taxonomy.js";
import { IdSchema } from "./common.js";

export const ForgetMemoryInputSchema = z.object({
  memory_id: IdSchema,
  workspace_id: IdSchema,
  project_id: IdSchema.optional(),
  mode: ForgetModeSchema,
  reason: z.string().optional()
});
export type ForgetMemoryInput = z.infer<typeof ForgetMemoryInputSchema>;

export const ForgetMemoryDataSchema = z.object({
  memory_id: IdSchema,
  new_status: z.enum(["archived", "deleted", "expired"]),
  effective_at: z.string().datetime()
});

export const ForgetMemoryResponseSchema = okEnvelope(ForgetMemoryDataSchema);
export type ForgetMemoryResponse = z.infer<typeof ForgetMemoryResponseSchema>;

export const ForgetMemoryToolResponseSchema = z.union([
  ForgetMemoryResponseSchema,
  errEnvelope()
]);
export type ForgetMemoryToolResponse = z.infer<
  typeof ForgetMemoryToolResponseSchema
>;

