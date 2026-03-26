import crypto from "node:crypto";

export type DedupeStatus = "unique" | "exact_duplicate" | "possible_duplicate";

export function normalizeForDedupe(content: string): string {
  return content
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function contentHash(normalizedContent: string): string {
  return crypto.createHash("sha256").update(normalizedContent, "utf8").digest("hex");
}

export function classifyDedupe(params: {
  exactMatch: boolean;
  maxSimilarity?: number; // 0..1
  nearDuplicateThreshold?: number; // default 0.92
}): DedupeStatus {
  if (params.exactMatch) return "exact_duplicate";
  const threshold = params.nearDuplicateThreshold ?? 0.92;
  const sim = params.maxSimilarity;
  if (typeof sim === "number" && Number.isFinite(sim) && sim >= threshold) {
    return "possible_duplicate";
  }
  return "unique";
}

