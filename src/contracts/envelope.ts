import { z } from "zod";
import { ErrorCodeSchema, WarningCodeSchema } from "./taxonomy.js";

export const WarningSchema = z.object({
  code: WarningCodeSchema,
  message: z.string().min(1),
  details: z.record(z.unknown()).optional()
});
export type Warning = z.infer<typeof WarningSchema>;

export const ErrorSchema = z.object({
  code: ErrorCodeSchema,
  message: z.string().min(1),
  details: z.record(z.unknown()).optional()
});
export type ToolError = z.infer<typeof ErrorSchema>;

export const MetaSchema = z.object({
  request_id: z.string().min(1)
});
export type Meta = z.infer<typeof MetaSchema>;

export function okEnvelope<DataSchema extends z.ZodTypeAny>(data: DataSchema) {
  return z.object({
    ok: z.literal(true),
    data,
    warnings: z.array(WarningSchema).default([]),
    error: z.null().default(null),
    meta: MetaSchema
  });
}

export function errEnvelope() {
  return z.object({
    ok: z.literal(false),
    data: z.null().default(null),
    warnings: z.array(WarningSchema).default([]),
    error: ErrorSchema,
    meta: MetaSchema
  });
}

