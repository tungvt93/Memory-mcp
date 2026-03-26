import { describe, expect, it } from "vitest";
import { GetContextPackResponseSchema } from "./get_context_pack.js";
import { RememberResponseSchema } from "./remember.js";
import { RecallResponseSchema } from "./recall.js";
import { ForgetMemoryResponseSchema } from "./forget_memory.js";
import { UpdateMemoryResponseSchema } from "./update_memory.js";
import { RememberFactsResponseSchema } from "./remember_facts.js";
import { UpdateMemoryInputSchema } from "./update_memory.js";
import { RememberFactsInputSchema } from "./remember_facts.js";

describe("tool contracts", () => {
  it("remember response parses", () => {
    const parsed = RememberResponseSchema.parse({
      ok: true,
      data: {
        memory_id: "m1",
        status: "active",
        normalized_summary: "x",
        fact_count: 0,
        dedupe_status: "unique",
        vector_index_status: "indexed"
      },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });
    expect(parsed.ok).toBe(true);
  });

  it("recall response parses and has canonical fields", () => {
    const parsed = RecallResponseSchema.parse({
      ok: true,
      data: { summary: "", facts: [], memories: [] },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });
    expect(typeof parsed.data.summary).toBe("string");
    expect(Array.isArray(parsed.data.facts)).toBe(true);
    expect(Array.isArray(parsed.data.memories)).toBe(true);
  });

  it("get_context_pack response always includes canonical and bucket keys", () => {
    const parsed = GetContextPackResponseSchema.parse({
      ok: true,
      data: {
        summary: "",
        facts: [],
        memories: [],
        next_actions: [],
        project_facts: [],
        coding_conventions: [],
        recent_decisions: [],
        open_blockers: [],
        related_history: [],
        sources: []
      },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });

    expect(parsed.data).toHaveProperty("summary");
    expect(parsed.data).toHaveProperty("facts");
    expect(parsed.data).toHaveProperty("memories");
    expect(Array.isArray(parsed.warnings)).toBe(true);

    for (const k of [
      "next_actions",
      "project_facts",
      "coding_conventions",
      "recent_decisions",
      "open_blockers",
      "related_history",
      "sources"
    ]) {
      expect(parsed.data).toHaveProperty(k);
    }
  });

  it("update_memory input parses", () => {
    const parsed = UpdateMemoryInputSchema.parse({
      memory_id: "550e8400-e29b-41d4-a716-446655440000",
      workspace_id: "ws1",
      expected_version: 1,
      scope_level: "project",
      project_id: "p1",
      content: "new body"
    });
    expect(parsed.expected_version).toBe(1);
  });

  it("remember_facts input parses", () => {
    const parsed = RememberFactsInputSchema.parse({
      memory_id: "550e8400-e29b-41d4-a716-446655440000",
      workspace_id: "ws1",
      scope_level: "project",
      project_id: "p1",
      facts: [
        { subject: "A", predicate: "likes", object: "B", confidence: 0.9 }
      ]
    });
    expect(parsed.facts).toHaveLength(1);
  });

  it("update_memory response parses", () => {
    const parsed = UpdateMemoryResponseSchema.parse({
      ok: true,
      data: {
        memory_id: "m1",
        version: 2,
        vector_index_status: "indexed"
      },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });
    expect(parsed.ok).toBe(true);
  });

  it("remember_facts response parses", () => {
    const parsed = RememberFactsResponseSchema.parse({
      ok: true,
      data: {
        memory_id: "m1",
        facts_written: 2
      },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });
    expect(parsed.ok).toBe(true);
  });

  it("forget_memory response parses", () => {
    const parsed = ForgetMemoryResponseSchema.parse({
      ok: true,
      data: {
        memory_id: "m1",
        new_status: "archived",
        effective_at: new Date().toISOString()
      },
      warnings: [],
      error: null,
      meta: { request_id: "r1" }
    });
    expect(parsed.ok).toBe(true);
  });
});

