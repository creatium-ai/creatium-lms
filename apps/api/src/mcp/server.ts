import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { callTool } from './call-tool.js';
import { type Caller } from './caller.js';
import { asText, toolsFor, type PreparedTool } from './tools.js';

// The SDK checks the arguments with the route's own schemas first; the route then checks them
// again as it checks any request, and stays the authority.
function register(server: McpServer, { route, input }: PreparedTool, caller: Caller): void {
  const { name, description, writes = false, openWorld = false } = route.mcp;
  const annotations = {
    readOnlyHint: !writes,
    destructiveHint: false,
    idempotentHint: !writes,
    openWorldHint: openWorld,
  };
  if (input) {
    server.registerTool(name, { description, annotations, inputSchema: input }, (args) =>
      callTool(route, route.method === 'get' ? asText(args) : args, caller),
    );
  } else {
    server.registerTool(name, { description, annotations }, () =>
      callTool(route, undefined, caller),
    );
  }
}

// The SDK answers questions about tools only once it was given one. Without this, a person whose
// groups are all off would get "no such method", which assistants show as a broken server.
function answerNoTools(server: McpServer): void {
  server.registerTool('none', {}, () => ({ content: [] })).remove();
}

/**
 * An MCP server for one request and one caller. Only the tools they may call are registered, so
 * the list shows no others and calling one is "not found", the same as a tool that does not exist.
 */
export function createMcpServer(tools: readonly PreparedTool[], caller: Caller): McpServer {
  const server = new McpServer({ name: 'open-lms', version: process.env.APP_VERSION ?? 'dev' });
  const offered = toolsFor(caller.principal, tools);
  for (const tool of offered) {
    register(server, tool, caller);
  }
  if (offered.length === 0) {
    answerNoTools(server);
  }
  return server;
}
