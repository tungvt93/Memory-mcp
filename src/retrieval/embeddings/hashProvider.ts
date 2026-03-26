import crypto from "node:crypto";
import type { EmbeddingProvider, EmbedResult } from "./provider.js";

function toUnitLength(vec: number[]): number[] {
  let sumSq = 0;
  for (const v of vec) sumSq += v * v;
  const norm = Math.sqrt(sumSq) || 1;
  return vec.map((v) => v / norm);
}

/**
 * Deterministic local-first embedding.
 *
 * Not a semantic embedding; used only to keep the system executable without external providers.
 * Dimension must match Qdrant collection dimension.
 */
export class HashEmbeddingProvider implements EmbeddingProvider {
  public readonly name = "hash";
  public readonly dimension: number;

  public constructor(dimension: number) {
    if (!Number.isFinite(dimension) || dimension <= 0) {
      throw new Error(`Invalid embedding dimension: ${dimension}`);
    }
    this.dimension = dimension;
  }

  public async embed(text: string): Promise<EmbedResult> {
    const buf = crypto.createHash("sha256").update(text, "utf8").digest();
    const vec = new Array<number>(this.dimension).fill(0);

    // Expand the 32 bytes into `dimension` floats deterministically.
    for (let i = 0; i < this.dimension; i++) {
      const b = buf[i % buf.length]!;
      // map byte 0..255 -> -1..1
      vec[i] = (b / 127.5) - 1;
    }

    return { vector: toUnitLength(vec) };
  }
}

