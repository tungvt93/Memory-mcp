import type {
  MemoryStatus,
  MemoryType,
  ScopeLevel,
  SourceType
} from "../contracts/taxonomy.js";

export type MemoryRow = {
  id: string;
  scope_level: ScopeLevel;
  workspace_id: string;
  project_id: string | null;
  agent_id: string | null;
  task_id: string | null;
  session_id: string | null;
  memory_type: MemoryType;
  title: string;
  content: string;
  summary: string;
  importance_score: number;
  confidence_score: number;
  source_type: SourceType;
  source_ref: string | null;
  tags: string[];
  status: MemoryStatus;
  expires_at: string | null;
  version: number;
  created_by: string;
  updated_by: string;
  created_at: string;
  updated_at: string;
  last_accessed_at: string | null;
};

export type InsertMemoryRow = {
  scope_level: ScopeLevel;
  workspace_id: string;
  project_id?: string | null;
  agent_id?: string | null;
  task_id?: string | null;
  session_id?: string | null;
  memory_type: MemoryType;
  title: string;
  content: string;
  summary: string;
  importance_score: number;
  confidence_score: number;
  source_type: SourceType;
  source_ref?: string | null;
  tags: string[];
  expires_at?: string | null;
  created_by: string;
  updated_by: string;
};

export type MemoryEmbeddingRow = {
  memory_id: string;
  embedding_model: string;
  embedding_version: string;
  embedding_dimension: number;
  qdrant_point_id: string | null;
  index_status: string;
  last_indexed_at: string | null;
  index_error: string | null;
};

export type MemoryFactRow = {
  id: string;
  memory_id: string;
  subject: string;
  predicate: string;
  object: string;
  confidence: number;
  is_current: boolean;
  valid_from: string | null;
  valid_to: string | null;
};
