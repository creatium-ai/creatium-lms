import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { callTool } from './call-tool.js';
import { type Caller } from './caller.js';
import { askInResult, securitySchemes } from './step-up.js';
import { answering, asText, needsConsent, type PreparedTool } from './tools.js';

// The SDK checks the arguments with the route's own schemas first; the route then checks them
// again as it checks any request, and stays the authority.
function register(server: McpServer, tool: PreparedTool, caller: Caller): void {
  const { route, input } = tool;
  const { name, description, writes, replaces = false } = route.mcp;
  const annotations = {
    readOnlyHint: !writes,
    destructiveHint: replaces,
    idempotentHint: !writes,
    openWorldHint: false,
  };
  const about = { description, annotations, _meta: { securitySchemes: securitySchemes(writes) } };
  const run = async (args?: Record<string, unknown>) =>
    needsConsent(caller.principal, tool)
      ? askInResult(tool, caller)
      : callTool(route, args, caller);
  if (input) {
    server.registerTool(name, { ...about, inputSchema: input }, (args) =>
      run(route.method === 'get' ? asText(args) : args),
    );
  } else {
    server.registerTool(name, about, () => run());
  }
}

// The SDK answers questions about tools only once it was given one. Without this, a person whose
// groups are all off would get "no such method", which assistants show as a broken server.
function answerNoTools(server: McpServer): void {
  server.registerTool('none', {}, () => ({ content: [] })).remove();
}

/**
 * An MCP server for one request and one caller. Only the tools that answer them are registered, so
 * calling another one is "not found", the same as a tool that does not exist.
 */
export function createMcpServer(tools: readonly PreparedTool[], caller: Caller): McpServer {
  const server = new McpServer({ name: 'open-lms', version: process.env.APP_VERSION ?? 'dev' });
  const registered = answering(caller.principal, tools);
  for (const tool of registered) {
    register(server, tool, caller);
  }
  if (registered.length === 0) {
    answerNoTools(server);
  }
  return server;
}
