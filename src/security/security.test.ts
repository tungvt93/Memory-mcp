import { describe, expect, it } from "vitest";
import { assertScopeAllowed } from "./scope.js";
import { redactOrReject } from "./redaction.js";

describe("security: scope guard", () => {
  it("allows global scope with only workspace_id", () => {
    expect(() =>
      assertScopeAllowed({ scope_level: "global", workspace_id: "ws" })
    ).not.toThrow();
  });

  it("rejects global scope if project_id provided", () => {
    expect(() =>
      assertScopeAllowed({
        scope_level: "global",
        workspace_id: "ws",
        project_id: "p"
      })
    ).toThrow();
  });

  it("requires project_id for project scope", () => {
    expect(() =>
      assertScopeAllowed({ scope_level: "project", workspace_id: "ws" })
    ).toThrow();
  });

  it("requires project_id+task_id for task scope", () => {
    expect(() =>
      assertScopeAllowed({
        scope_level: "task",
        workspace_id: "ws",
        project_id: "p"
      })
    ).toThrow();
  });

  it("requires project_id+session_id for session scope", () => {
    expect(() =>
      assertScopeAllowed({
        scope_level: "session",
        workspace_id: "ws",
        project_id: "p",
        session_id: "s"
      })
    ).not.toThrow();
  });
});

describe("security: redaction/reject policy", () => {
  it("rejects OpenAI-style API keys", () => {
    const r = redactOrReject("key=sk-1234567890abcdefghij1234567890");
    expect(r.action).toBe("reject");
  });

  it("redacts password assignments", () => {
    const r = redactOrReject('password="supersecret"');
    expect(r.action).toBe("redact");
    if (r.action === "redact") {
      expect(r.content).toContain("***REDACTED***");
    }
  });

  it("redacts JWT-like tokens", () => {
    const r = redactOrReject("Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.aaa.bbb");
    expect(["redact", "reject", "allow"]).toContain(r.action);
    // policy is redact for jwt pattern, so enforce redact
    expect(r.action).toBe("redact");
  });
});

