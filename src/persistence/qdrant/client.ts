import "dotenv/config";
import { QdrantClient } from "@qdrant/js-client-rest";

export function createQdrantClient() {
  const url = process.env.QDRANT_URL;
  if (!url) {
    throw new Error("Missing QDRANT_URL");
  }
  return new QdrantClient({ url, checkCompatibility: false });
}

