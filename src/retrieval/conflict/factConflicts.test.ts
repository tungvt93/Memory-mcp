import { describe, expect, it } from "vitest";
import { detectFactConflicts } from "./factConflicts.js";

const base = {
  is_current: true,
  valid_from: null as string | null,
  valid_to: null as string | null
};

describe("detectFactConflicts", () => {
  it("returns null when objects agree", () => {
    const w = detectFactConflicts([
      {
        id: "a",
        memory_id: "m1",
        subject: "Alice",
        predicate: "age",
        object: "30",
        ...base
      },
      {
        id: "b",
        memory_id: "m1",
        subject: "Alice",
        predicate: "age",
        object: "30",
        ...base
      }
    ]);
    expect(w).toBeNull();
  });

  it("flags different objects for same subject+predicate", () => {
    const w = detectFactConflicts([
      {
        id: "a",
        memory_id: "m1",
        subject: "Alice",
        predicate: "age",
        object: "30",
        ...base
      },
      {
        id: "b",
        memory_id: "m2",
        subject: "Alice",
        predicate: "age",
        object: "31",
        ...base
      }
    ]);
    expect(w).not.toBeNull();
    expect(w!.code).toBe("CONFLICTING_FACTS");
    expect(w!.details.groups[0].objects.sort()).toEqual(["30", "31"]);
  });

  it("ignores inactive facts", () => {
    const w = detectFactConflicts([
      {
        id: "a",
        memory_id: "m1",
        subject: "X",
        predicate: "p",
        object: "1",
        ...base,
        is_current: false
      },
      {
        id: "b",
        memory_id: "m2",
        subject: "X",
        predicate: "p",
        object: "2",
        ...base
      }
    ]);
    expect(w).toBeNull();
  });
});
