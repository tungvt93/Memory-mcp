import { v4 as uuidv4 } from "uuid";

export type OpContext = {
  request_id: string;
  actor: string;
};

export function newOpContext(actor?: string): OpContext {
  return {
    request_id: uuidv4(),
    actor: actor ?? (process.env.MCP_ACTOR || "local")
  };
}
