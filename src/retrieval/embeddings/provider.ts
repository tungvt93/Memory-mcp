export type EmbedResult = {
  vector: number[];
};

export interface EmbeddingProvider {
  readonly name: string;
  readonly dimension: number;
  embed(text: string): Promise<EmbedResult>;
}

