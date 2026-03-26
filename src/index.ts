import dotenv from "dotenv";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createAppDeps } from "./application/deps.js";
import { createMcpServer } from "./mcp/server.js";
import { ensureCollectionExists } from "./persistence/qdrant/collection.js";
import { logger } from "./observability/logger.js";

dotenv.config({ override: true });

async function main() {
  try {
    const q = await ensureCollectionExists();
    logger.info(
      { collection: q.collectionName, created: q.created },
      "Qdrant collection ready"
    );
  } catch (err) {
    logger.warn({ err }, "Qdrant bootstrap failed; vector ops may fail until fixed");
  }

  const deps = createAppDeps();
  const mcp = createMcpServer(deps);
  const transport = new StdioServerTransport();
  await mcp.connect(transport);
}

main().catch((err) => {
  logger.fatal({ err }, "memory-mcp exited");
  process.exit(1);
});
