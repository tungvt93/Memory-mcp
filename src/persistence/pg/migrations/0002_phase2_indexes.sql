-- Phase 2: support conflict detection queries on structured facts

CREATE INDEX IF NOT EXISTS memory_facts_subject_predicate_idx
  ON memory_facts (subject, predicate);
