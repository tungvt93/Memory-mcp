export type ScoreWeights = {
  relevance: number;
  importance: number;
  confidence: number;
  recency: number;
};

export type ScoreComponents = {
  relevance: number;
  importance: number;
  confidence: number;
  recency: number;
};

export type ScoreResult = ScoreComponents & {
  total: number;
};

function clamp01(x: number): number {
  if (!Number.isFinite(x)) return 0;
  return Math.max(0, Math.min(1, x));
}

export const DEFAULT_WEIGHTS: ScoreWeights = {
  relevance: 0.55,
  importance: 0.2,
  confidence: 0.2,
  recency: 0.05
};

export function scoreMemory(
  components: ScoreComponents,
  weights: ScoreWeights = DEFAULT_WEIGHTS
): ScoreResult {
  const c = {
    relevance: clamp01(components.relevance),
    importance: clamp01(components.importance),
    confidence: clamp01(components.confidence),
    recency: clamp01(components.recency)
  };

  const wSum = weights.relevance + weights.importance + weights.confidence + weights.recency;
  const norm = wSum === 0 ? 1 : wSum;

  const total =
    (c.relevance * weights.relevance +
      c.importance * weights.importance +
      c.confidence * weights.confidence +
      c.recency * weights.recency) /
    norm;

  return { ...c, total };
}

