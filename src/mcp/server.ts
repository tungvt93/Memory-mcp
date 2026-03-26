import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { RememberInputSchema } from "../contracts/tools/remember.js";
import { RecallInputSchema } from "../contracts/tools/recall.js";
import { GetContextPackInputSchema } from "../contracts/tools/get_context_pack.js";
import { ForgetMemoryInputSchema } from "../contracts/tools/forget_memory.js";
import { UpdateMemoryInputSchema } from "../contracts/tools/update_memory.js";
import { RememberFactsInputSchema } from "../contracts/tools/remember_facts.js";
import type { AppDeps } from "../application/deps.js";
import { newOpContext } from "../application/opContext.js";
import { rememberMemory } from "../application/rememberMemory.js";
import { recallMemories } from "../application/recallMemories.js";
import { getContextPack } from "../application/getContextPack.js";
import { forgetMemory } from "../application/forgetMemory.js";
import { updateMemory } from "../application/updateMemory.js";
import { rememberFacts } from "../application/rememberFacts.js";
import { logger } from "../observability/logger.js";

function asToolResult(payload: unknown, isError: boolean): CallToolResult {
  const text = JSON.stringify(payload);
  return {
    content: [{ type: "text", text }],
    structuredContent: payload as Record<string, unknown>,
    isError
  };
}

export function createMcpServer(deps: AppDeps): McpServer {
  const mcp = new McpServer({ name: "memory-mcp", version: "0.2.0" });

  mcp.registerTool(
    "remember",
    {
      description:
        "Lưu memory có cấu trúc (semantic/episodic/procedural/session) với scope và metadata.",
      inputSchema: RememberInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await rememberMemory(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "remember",
        latency_ms: latency,
        ok: out.ok,
        dedupe_status: out.ok ? out.data.dedupe_status : undefined,
        vector_index_status: out.ok ? out.data.vector_index_status : undefined,
        result_count: out.ok ? 1 : 0
      });
      return asToolResult(out, !out.ok);
    }
  );

  mcp.registerTool(
    "recall",
    {
      description:
        "Truy xuất memory theo query (vector + metadata), có fallback khi Qdrant/embedding lỗi.",
      inputSchema: RecallInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await recallMemories(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "recall",
        latency_ms: latency,
        ok: out.ok,
        result_count: out.ok ? out.data.memories.length : 0,
        conflict_warnings: out.ok
          ? out.warnings.filter((w) => w.code === "CONFLICTING_FACTS").length
          : 0
      });
      return asToolResult(out, !out.ok);
    }
  );

  mcp.registerTool(
    "get_context_pack",
    {
      description:
        "Đóng gói context cho task (semantic + procedural + episodic).",
      inputSchema: GetContextPackInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await getContextPack(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "get_context_pack",
        latency_ms: latency,
        warning_count: out.ok ? out.warnings.length : 0,
        conflict_warnings: out.ok
          ? out.warnings.filter((w) => w.code === "CONFLICTING_FACTS").length
          : 0,
        ok: out.ok,
        result_count: out.ok ? out.data.memories.length : 0
      });
      return asToolResult(out, !out.ok);
    }
  );

  mcp.registerTool(
    "update_memory",
    {
      description:
        "Cap nhat memory (version-aware). Can expected_version trung voi memories.version.",
      inputSchema: UpdateMemoryInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await updateMemory(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "update_memory",
        latency_ms: latency,
        ok: out.ok,
        result_count: out.ok ? 1 : 0,
        vector_index_status: out.ok ? out.data.vector_index_status : undefined
      });
      return asToolResult(out, !out.ok);
    }
  );

  mcp.registerTool(
    "remember_facts",
    {
      description:
        "Ghi cac fact (subject-predicate-object) gan voi memory_id da ton tai.",
      inputSchema: RememberFactsInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await rememberFacts(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "remember_facts",
        latency_ms: latency,
        ok: out.ok,
        result_count: out.ok ? out.data.facts_written : 0
      });
      return asToolResult(out, !out.ok);
    }
  );

  mcp.registerTool(
    "forget_memory",
    {
      description: "Soft-delete / archive / expire memory theo mode.",
      inputSchema: ForgetMemoryInputSchema
    },
    async (args) => {
      const ctx = newOpContext();
      const t0 = Date.now();
      const out = await forgetMemory(deps, ctx, args);
      const latency = Date.now() - t0;
      logger.info({
        request_id: ctx.request_id,
        tool_name: "forget_memory",
        latency_ms: latency,
        ok: out.ok,
        result_count: out.ok ? 1 : 0
      });
      return asToolResult(out, !out.ok);
    }
  );

  return mcp;
}
