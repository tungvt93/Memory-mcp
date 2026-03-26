export type FactConflictInput = {
  id: string;
  memory_id: string;
  subject: string;
  predicate: string;
  object: string;
  is_current: boolean;
  valid_from: string | null;
  valid_to: string | null;
};

export type FactConflictWarning = {
  code: "CONFLICTING_FACTS";
  message: string;
  details: {
    groups: Array<{
      subject: string;
      predicate: string;
      objects: string[];
      fact_ids: string[];
      memory_ids: string[];
    }>;
  };
};

function factIsTemporallyActive(
  f: FactConflictInput,
  nowMs: number
): boolean {
  if (!f.is_current) return false;
  if (f.valid_from != null) {
    const t = Date.parse(f.valid_from);
    if (!Number.isNaN(t) && t > nowMs) return false;
  }
  if (f.valid_to != null) {
    const t = Date.parse(f.valid_to);
    if (!Number.isNaN(t) && t < nowMs) return false;
  }
  return true;
}

/**
 * Detects contradicting objects for the same (subject, predicate) among active facts.
 */
export function detectFactConflicts(
  facts: FactConflictInput[],
  now: Date = new Date()
): FactConflictWarning | null {
  const nowMs = now.getTime();
  const active = facts.filter((f) => factIsTemporallyActive(f, nowMs));
  const byKey = new Map<string, FactConflictInput[]>();
  for (const f of active) {
    const k = `${f.subject}\0${f.predicate}`;
    const list = byKey.get(k);
    if (list) list.push(f);
    else byKey.set(k, [f]);
  }

  const groups: FactConflictWarning["details"]["groups"] = [];

  for (const [, list] of byKey) {
    const objects = new Set<string>();
    for (const f of list) {
      objects.add(f.object.trim());
    }
    if (objects.size <= 1) continue;

    groups.push({
      subject: list[0].subject,
      predicate: list[0].predicate,
      objects: [...objects],
      fact_ids: list.map((x) => x.id),
      memory_ids: [...new Set(list.map((x) => x.memory_id))]
    });
  }

  if (groups.length === 0) return null;

  return {
    code: "CONFLICTING_FACTS",
    message:
      "Multiple conflicting fact objects for the same subject and predicate",
    details: { groups }
  };
}
