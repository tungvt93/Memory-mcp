import dotenv from "dotenv";
import type { Pool } from "pg";
import type { QdrantClient } from "@qdrant/js-client-rest";
import { createPool } from "../persistence/pg/pool.js";
import { createQdrantClient } from "../persistence/qdrant/client.js";
import type { EmbeddingProvider } from "../retrieval/embeddings/provider.js";
import { HashEmbeddingProvider } from "../retrieval/embeddings/hashProvider.js";

dotenv.config({ override: true });

export type AppDeps = {
  pool: Pool;
  qdrant: QdrantClient;
  collection: string;
  embedder: EmbeddingProvider;
};

export function getQdrantCollection(): string {
  return process.env.QDRANT_COLLECTION || "memories";
}

export function getEmbeddingDimension(): number {
  const raw = process.env.EMBEDDING_DIMENSION;
  const dim = raw ? Number(raw) : 384;
  if (!Number.isFinite(dim) || dim <= 0) {
    throw new Error(`Invalid EMBEDDING_DIMENSION: ${raw ?? ""}`);
  }
  return dim;
}

export function createAppDeps(): AppDeps {
  const pool = createPool();
  const qdrant = createQdrantClient();
  const collection = getQdrantCollection();
  const embedder = new HashEmbeddingProvider(getEmbeddingDimension());
  return { pool, qdrant, collection, embedder };
}
