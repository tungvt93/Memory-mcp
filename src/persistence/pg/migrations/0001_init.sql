-- 0001_init.sql

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'memory_type') THEN
    CREATE TYPE memory_type AS ENUM ('semantic', 'episodic', 'procedural', 'session');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'memory_status') THEN
    CREATE TYPE memory_status AS ENUM ('active', 'archived', 'deleted', 'expired');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'source_type') THEN
    CREATE TYPE source_type AS ENUM ('manual', 'chat', 'file', 'tool_result', 'codebase');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'scope_level') THEN
    CREATE TYPE scope_level AS ENUM ('global', 'workspace', 'project', 'agent', 'task', 'session');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  scope_level scope_level NOT NULL,
  workspace_id TEXT NOT NULL,
  project_id TEXT NULL,
  agent_id TEXT NULL,
  task_id TEXT NULL,
  session_id TEXT NULL,

  memory_type memory_type NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  summary TEXT NOT NULL,

  importance_score DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.5,

  source_type source_type NOT NULL,
  source_ref TEXT NULL,
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,

  status memory_status NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ NULL,

  version INTEGER NOT NULL DEFAULT 1,

  created_by TEXT NOT NULL,
  updated_by TEXT NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_accessed_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS memories_scope_idx
  ON memories (workspace_id, project_id, agent_id, task_id, session_id, scope_level);

CREATE INDEX IF NOT EXISTS memories_status_idx
  ON memories (status);

CREATE INDEX IF NOT EXISTS memories_updated_at_idx
  ON memories (updated_at DESC);

CREATE TABLE IF NOT EXISTS memory_embeddings (
  memory_id UUID PRIMARY KEY REFERENCES memories(id) ON DELETE CASCADE,
  embedding_model TEXT NOT NULL,
  embedding_version TEXT NOT NULL,
  embedding_dimension INTEGER NOT NULL,
  qdrant_point_id TEXT NULL,
  index_status TEXT NOT NULL,
  last_indexed_at TIMESTAMPTZ NULL,
  index_error TEXT NULL
);

CREATE TABLE IF NOT EXISTS memory_facts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  predicate TEXT NOT NULL,
  object TEXT NOT NULL,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  is_current BOOLEAN NOT NULL DEFAULT TRUE,
  valid_from TIMESTAMPTZ NULL,
  valid_to TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS memory_facts_memory_id_idx
  ON memory_facts (memory_id);

CREATE TABLE IF NOT EXISTS memory_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  from_memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  to_memory_id UUID NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
  link_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS memory_links_from_idx
  ON memory_links (from_memory_id);

CREATE INDEX IF NOT EXISTS memory_links_to_idx
  ON memory_links (to_memory_id);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id UUID NOT NULL,
  actor TEXT NOT NULL,
  payload_snapshot JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS audit_logs_target_idx
  ON audit_logs (target_type, target_id);

