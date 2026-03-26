import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { QdrantClient } from "@qdrant/js-client-rest";
import {
  createAppDeps,
  getEmbeddingDimension,
  type AppDeps
} from "../../application/deps.js";
import { forgetMemory } from "../../application/forgetMemory.js";
import { getContextPack } from "../../application/getContextPack.js";
import { newOpContext } from "../../application/opContext.js";
import { recallMemories } from "../../application/recallMemories.js";
import { rememberMemory } from "../../application/rememberMemory.js";
import { rememberFacts } from "../../application/rememberFacts.js";
import { updateMemory } from "../../application/updateMemory.js";
import { GetContextPackToolResponseSchema } from "../../contracts/tools/get_context_pack.js";
import type { EmbeddingProvider } from "../../retrieval/embeddings/provider.js";
import {
  deleteMemoriesByWorkspaces,
  getIntegrationPool
} from "./setup.js";

function qdrantSearchFails(real: QdrantClient): QdrantClient {
  return new Proxy(real, {
    get(target, prop, receiver) {
      if (prop === "search") {
        return async () => {
          throw new Error("simulated_qdrant_search_failure");
        };
      }
      return Reflect.get(target, prop, receiver);
    }
  }) as QdrantClient;
}

function failingEmbedder(dimension: number): EmbeddingProvider {
  return {
    name: "integration-fail-embed",
    dimension,
    async embed() {
      throw new Error("simulated_embedding_failure");
    }
  };
}

describe(
  "Memory MCP integration",
  () => {
  let poolOnly: Awaited<ReturnType<typeof getIntegrationPool>>;
  let deps: AppDeps | undefined;
  const workspaces: string[] = [];

  beforeAll(async () => {
    poolOnly = await getIntegrationPool();
    if (!poolOnly) return;
    deps = createAppDeps();
  });

  afterAll(async () => {
    if (poolOnly) {
      await deleteMemoriesByWorkspaces(poolOnly, workspaces);
    }
    await deps?.pool.end().catch(() => {});
    await poolOnly?.end().catch(() => {});
  });

  it("remember → recall finds the same memory in scope", async () => {
    if (!poolOnly || !deps) {
      console.warn(
        "[integration] Postgres unavailable — skipping (start compose or unset SKIP_INTEGRATION)"
      );
      return;
    }

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `integration-marker-${randomUUID()}`;
    const remember = await rememberMemory(deps, newOpContext(), {
      content: `Important fact about ${marker} for recall test.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual",
      title: `${marker} title`
    });
    expect(remember.ok).toBe(true);
    if (!remember.ok) return;
    expect(remember.data.memory_id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    );

    const recall = await recallMemories(deps, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      scope_level: "project",
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;
    const ids = recall.data.memories.map((m) => m.id);
    expect(ids).toContain(remember.data.memory_id);
  });

  it("get_context_pack returns canonical envelope + data fields", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    workspaces.push(workspace_id);

    const pack = await getContextPack(deps, newOpContext(), {
      task_description: "Verify context pack keys",
      workspace_id,
      scope_level: "workspace",
      top_k: 5
    });

    const parsed = GetContextPackToolResponseSchema.safeParse(pack);
    expect(parsed.success, JSON.stringify(pack)).toBe(true);
    if (!parsed.success || !parsed.data.ok) return;

    const d = parsed.data.data;
    expect(d).toMatchObject({
      summary: expect.any(String),
      facts: expect.any(Array),
      memories: expect.any(Array),
      next_actions: expect.any(Array),
      project_facts: expect.any(Array),
      coding_conventions: expect.any(Array),
      recent_decisions: expect.any(Array),
      open_blockers: expect.any(Array),
      related_history: expect.any(Array),
      sources: expect.any(Array)
    });
  });

  it("forget_memory removes memory from active recall", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `forget-marker-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Content ${marker} to be forgotten.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;
    const memoryId = remembered.data.memory_id;

    const before = await recallMemories(deps, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(before.ok).toBe(true);
    if (!before.ok) return;
    expect(before.data.memories.map((m) => m.id)).toContain(memoryId);

    const forgot = await forgetMemory(deps, newOpContext(), {
      memory_id: memoryId,
      workspace_id,
      project_id,
      mode: "archive"
    });
    expect(forgot.ok).toBe(true);

    const after = await recallMemories(deps, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(after.ok).toBe(true);
    if (!after.ok) return;
    expect(after.data.memories.map((m) => m.id)).not.toContain(memoryId);
  });

  it("project B cannot recall project A memory (scope isolation)", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_a = `int-pa-${randomUUID()}`;
    const project_b = `int-pb-${randomUUID()}`;
    workspaces.push(workspace_id);

    const secret = `secret-alpha-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Secret ${secret} only for project A.`,
      scope_level: "project",
      workspace_id,
      project_id: project_a,
      memory_type: "semantic",
      source_type: "manual",
      title: secret
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;

    const cross = await recallMemories(deps, newOpContext(), {
      query: secret,
      workspace_id,
      project_id: project_b,
      scope_level: "project",
      top_k: 10
    });
    expect(cross.ok).toBe(true);
    if (!cross.ok) return;
    const ids = cross.data.memories.map((m) => m.id);
    expect(ids).not.toContain(remembered.data.memory_id);
  });

  it("Qdrant search failure → ok recall + VECTOR_SEARCH_UNAVAILABLE + DEGRADED_RETRIEVAL_MODE", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `qdrant-fail-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Fact ${marker} for degraded path.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual",
      title: marker
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;

    const bad: AppDeps = {
      ...deps,
      qdrant: qdrantSearchFails(deps.qdrant)
    };

    const recall = await recallMemories(bad, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;

    const codes = recall.warnings.map((w) => w.code);
    expect(codes).toContain("VECTOR_SEARCH_UNAVAILABLE");
    expect(codes).toContain("DEGRADED_RETRIEVAL_MODE");
    expect(recall.data.memories.map((m) => m.id)).toContain(
      remembered.data.memory_id
    );
  });

  it("update_memory → recall returns new content", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `upd-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Original ${marker} content.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;
    const memoryId = remembered.data.memory_id;

    const updated = await updateMemory(deps, newOpContext(), {
      memory_id: memoryId,
      workspace_id,
      project_id,
      expected_version: 1,
      scope_level: "project",
      content: `Updated ${marker} replacement text.`
    });
    expect(updated.ok).toBe(true);
    if (!updated.ok) return;
    expect(updated.data.version).toBe(2);

    const recall = await recallMemories(deps, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;
    const found = recall.data.memories.find((m) => m.id === memoryId);
    expect(found?.summary).toContain("Updated");
  });

  it("update_memory rejects wrong expected_version", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `V conflict test ${randomUUID()}`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;

    const out = await updateMemory(deps, newOpContext(), {
      memory_id: remembered.data.memory_id,
      workspace_id,
      project_id,
      expected_version: 99,
      scope_level: "project",
      content: "nope"
    });
    expect(out.ok).toBe(false);
    if (out.ok) return;
    expect(out.error.code).toBe("VERSION_CONFLICT");
  });

  it("remember_facts → recall includes structured facts", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const key = `fact-key-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Holder ${key} for facts.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;

    const rf = await rememberFacts(deps, newOpContext(), {
      memory_id: remembered.data.memory_id,
      workspace_id,
      project_id,
      scope_level: "project",
      facts: [
        {
          subject: "ServiceX",
          predicate: "port",
          object: "8080",
          confidence: 0.95
        }
      ]
    });
    expect(rf.ok).toBe(true);
    if (!rf.ok) return;

    const recall = await recallMemories(deps, newOpContext(), {
      query: key,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;
    expect(
      recall.data.facts.some(
        (f) =>
          f.subject === "ServiceX" &&
          f.predicate === "port" &&
          f.object === "8080"
      )
    ).toBe(true);
  });

  it("conflicting facts in workspace → CONFLICTING_FACTS warning on recall", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const share = `conf-${randomUUID()}`;
    const a = await rememberMemory(deps, newOpContext(), {
      content: `Memory A ${share}.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    const b = await rememberMemory(deps, newOpContext(), {
      content: `Memory B ${share}.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;

    await rememberFacts(deps, newOpContext(), {
      memory_id: a.data.memory_id,
      workspace_id,
      project_id,
      scope_level: "project",
      facts: [{ subject: "X", predicate: "status", object: "ok" }]
    });
    await rememberFacts(deps, newOpContext(), {
      memory_id: b.data.memory_id,
      workspace_id,
      project_id,
      scope_level: "project",
      facts: [{ subject: "X", predicate: "status", object: "fail" }]
    });

    const recall = await recallMemories(deps, newOpContext(), {
      query: share,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;
    expect(recall.warnings.some((w) => w.code === "CONFLICTING_FACTS")).toBe(
      true
    );
  });

  it("expired memory excluded from recall", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `ttl-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `TTL ${marker} content.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual"
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;
    const memoryId = remembered.data.memory_id;

    const past = new Date(Date.now() - 86_400_000).toISOString();
    const updated = await updateMemory(deps, newOpContext(), {
      memory_id: memoryId,
      workspace_id,
      project_id,
      expected_version: 1,
      scope_level: "project",
      expires_at: past
    });
    expect(updated.ok).toBe(true);

    const recall = await recallMemories(deps, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;
    expect(recall.data.memories.map((m) => m.id)).not.toContain(memoryId);
  });

  it("embedding failure → ok recall + EMBEDDING_UNAVAILABLE + DEGRADED_RETRIEVAL_MODE", async () => {
    if (!poolOnly || !deps) return;

    const workspace_id = `int-ws-${randomUUID()}`;
    const project_id = `int-proj-${randomUUID()}`;
    workspaces.push(workspace_id);

    const marker = `embed-fail-${randomUUID()}`;
    const remembered = await rememberMemory(deps, newOpContext(), {
      content: `Fact ${marker} for embedding failure path.`,
      scope_level: "project",
      workspace_id,
      project_id,
      memory_type: "semantic",
      source_type: "manual",
      title: marker
    });
    expect(remembered.ok).toBe(true);
    if (!remembered.ok) return;

    const bad: AppDeps = {
      ...deps,
      embedder: failingEmbedder(getEmbeddingDimension())
    };

    const recall = await recallMemories(bad, newOpContext(), {
      query: marker,
      workspace_id,
      project_id,
      top_k: 10
    });
    expect(recall.ok).toBe(true);
    if (!recall.ok) return;

    const codes = recall.warnings.map((w) => w.code);
    expect(codes).toContain("EMBEDDING_UNAVAILABLE");
    expect(codes).toContain("DEGRADED_RETRIEVAL_MODE");
    expect(recall.data.memories.map((m) => m.id)).toContain(
      remembered.data.memory_id
    );
  });
  },
  60_000
);
