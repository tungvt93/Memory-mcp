import { createQdrantClient } from "./client.js";

const DEFAULT_COLLECTION = "memories";
const DEFAULT_DIMENSION = 384;

function getCollectionName() {
  return process.env.QDRANT_COLLECTION || DEFAULT_COLLECTION;
}

function getDimension() {
  const raw = process.env.EMBEDDING_DIMENSION;
  const dim = raw ? Number(raw) : DEFAULT_DIMENSION;
  if (!Number.isFinite(dim) || dim <= 0) {
    throw new Error(`Invalid EMBEDDING_DIMENSION: ${raw ?? ""}`);
  }
  return dim;
}

export async function ensureCollectionExists() {
  const client = createQdrantClient();
  const collectionName = getCollectionName();
  const vectorSize = getDimension();

  try {
    await client.getCollection(collectionName);
    return { created: false, collectionName, vectorSize };
  } catch {
    // fallthrough to create
  }

  await client.createCollection(collectionName, {
    vectors: {
      size: vectorSize,
      distance: "Cosine"
    }
  });

  await client.createPayloadIndex(collectionName, {
    field_name: "workspace_id",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "project_id",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "agent_id",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "task_id",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "session_id",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "scope_level",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "memory_type",
    field_schema: "keyword"
  });
  await client.createPayloadIndex(collectionName, {
    field_name: "status",
    field_schema: "keyword"
  });

  return { created: true, collectionName, vectorSize };
}
