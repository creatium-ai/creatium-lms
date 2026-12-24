import { type Database } from '@open-lms/db';
import { checkCompany } from '../auth/authenticate.js';
import type { Express } from 'express';
import type { Log } from '../http/request-context.js';
import type { RouteTool } from '../http/route.js';
import type { AssistantAccess } from './access.js';
import { mountDiscovery } from './discovery.js';
import { mountMcp } from './endpoint.js';
import { mountRegistration } from './registration.js';

export interface AssistantOptions {
  db?: Database;
  mcp?: AssistantAccess;
  mcpOrigins?: readonly string[];
}

/** Everything AI assistants call: where to sign in, their client ID and /mcp. Nothing with MCP off. */
export function mountAssistants(
  app: Express,
  tools: readonly RouteTool[],
  { db, mcp, mcpOrigins = [] }: AssistantOptions,
  log: Log,
): void {
  if (!mcp) {
    return;
  }
  mountRegistration(app, mcp, log);
  mountMcp(app, {
    tools,
    authenticate: checkCompany(db, mcp.authenticate),
    challenge: mountDiscovery(app, mcp),
    log,
    allowedOrigins: mcpOrigins,
  });
}
