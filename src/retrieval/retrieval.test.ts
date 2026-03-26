import { describe, expect, it } from "vitest";
import { HashEmbeddingProvider } from "./embeddings/hashProvider.js";
import { scoreMemory } from "./scoring/scorer.js";
import { classifyDedupe, contentHash, normalizeForDedupe } from "./dedupe/dedupe.js";

describe("retrieval: hash embedding provider", () => {
  it("returns deterministic unit-length vectors of configured dimension", async () => {
    const p = new HashEmbeddingProvider(8);
    const a = await p.embed("hello");
    const b = await p.embed("hello");
    expect(a.vector).toHaveLength(8);
    expect(b.vector).toEqual(a.vector);

    const norm = Math.sqrt(a.vector.reduce((s, v) => s + v * v, 0));
    expect(norm).toBeGreaterThan(0.99);
    expect(norm).toBeLessThan(1.01);
  });
});

describe("retrieval: scoring", () => {
  it("clamps components and returns normalized total", () => {
    const r = scoreMemory({
      relevance: 2,
      importance: -1,
      confidence: 0.5,
      recency: 0.5
    });
    expect(r.relevance).toBe(1);
    expect(r.importance).toBe(0);
    expect(r.total).toBeGreaterThanOrEqual(0);
    expect(r.total).toBeLessThanOrEqual(1);
  });
});

describe("retrieval: dedupe", () => {
  it("normalizes and hashes content deterministically", () => {
    const n1 = normalizeForDedupe("  Hello   World ");
    const n2 = normalizeForDedupe("hello world");
    expect(n1).toBe(n2);
    expect(contentHash(n1)).toBe(contentHash(n2));
  });

  it("classifies dedupe status correctly", () => {
    expect(classifyDedupe({ exactMatch: true })).toBe("exact_duplicate");
    expect(classifyDedupe({ exactMatch: false, maxSimilarity: 0.95 })).toBe(
      "possible_duplicate"
    );
    expect(classifyDedupe({ exactMatch: false, maxSimilarity: 0.5 })).toBe("unique");
  });
});

