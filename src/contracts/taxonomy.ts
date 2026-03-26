import { z } from "zod";

export const ScopeLevelSchema = z.enum([
  "global",
  "workspace",
  "project",
  "agent",
  "task",
  "session"
]);
export type ScopeLevel = z.infer<typeof ScopeLevelSchema>;

export const MemoryTypeSchema = z.enum([
  "semantic",
  "episodic",
  "procedural",
  "session"
]);
export type MemoryType = z.infer<typeof MemoryTypeSchema>;

export const MemoryStatusSchema = z.enum([
  "active",
  "archived",
  "deleted",
  "expired"
]);
export type MemoryStatus = z.infer<typeof MemoryStatusSchema>;

export const SourceTypeSchema = z.enum([
  "manual",
  "chat",
  "file",
  "tool_result",
  "codebase"
]);
export type SourceType = z.infer<typeof SourceTypeSchema>;

export const ForgetModeSchema = z.enum(["archive", "delete", "expire"]);
export type ForgetMode = z.infer<typeof ForgetModeSchema>;

export const WarningCodeSchema = z.enum([
  "METADATA_SAVED_BUT_VECTOR_INDEX_FAILED",
  "VECTOR_INDEX_PENDING",
  "EMBEDDING_UNAVAILABLE",
  "VECTOR_SEARCH_UNAVAILABLE",
  "DEGRADED_RETRIEVAL_MODE",
  "SCOPE_PARTIALLY_APPLIED",
  "CONFLICTING_FACTS",
  "POSSIBLE_DUPLICATE_AFTER_UPDATE"
]);
export type WarningCode = z.infer<typeof WarningCodeSchema>;

export const ErrorCodeSchema = z.enum([
  "INVALID_INPUT",
  "SCOPE_VIOLATION",
  "DEPENDENCY_UNAVAILABLE",
  "NOT_FOUND",
  "CONFLICT",
  "VERSION_CONFLICT",
  "INTERNAL"
]);
export type ErrorCode = z.infer<typeof ErrorCodeSchema>;

