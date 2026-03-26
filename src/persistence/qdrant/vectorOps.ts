import type { QdrantClient } from "@qdrant/js-client-rest";

export type MemoryVectorPayload = {
  memory_id: string;
  workspace_id: string;
  project_id: string | null;
  agent_id: string | null;
  task_id: string | null;
  session_id: string | null;
  scope_level: string;
  memory_type: string;
  status: string;
};

export async function upsertMemoryVector(
  client: QdrantClient,
  collection: string,
  memoryId: string,
  vector: number[],
  payload: MemoryVectorPayload
): Promise<void> {
  await client.upsert(collection, {
    wait: true,
    points: [
      {
        id: memoryId,
        vector,
        payload: payload as Record<string, unknown>
      }
    ]
  });
}

export async function deleteMemoryVector(
  client: QdrantClient,
  collection: string,
  memoryId: string
): Promise<void> {
  await client.delete(collection, {
    wait: true,
    points: [memoryId]
  });
}

export type VectorSearchHit = {
  id: string;
  score: number;
};

/**
 * Workspace + active-only filter; narrow filters applied in app after PG hydrate.
 */
export async function searchSimilarMemories(
  client: QdrantClient,
  collection: string,
  queryVector: number[],
  workspaceId: string,
  limit: number
): Promise<VectorSearchHit[]> {
  const res = await client.search(collection, {
    vector: queryVector,
    limit,
    filter: {
      must: [
        { key: "workspace_id", match: { value: workspaceId } },
        { key: "status", match: { value: "active" } }
      ]
    },
    with_payload: false
  });

  return (res ?? []).map((p) => ({
    id: String(p.id),
    score: typeof p.score === "number" ? p.score : 0
  }));
}
