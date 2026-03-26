import pino from "pino";

/** MCP dùng stdout cho JSON-RPC; log phải đi stderr */
export const logger = pino(
  {
    level: process.env.LOG_LEVEL ?? "info",
    base: { service: "memory-mcp" }
  },
  pino.destination(2)
);
