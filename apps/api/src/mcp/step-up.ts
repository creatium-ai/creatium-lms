import { type CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { assistantScopes, type ActingAssistant } from '../auth/assistant-grant.js';
import { type Caller } from './caller.js';
import { logToolCall } from './events.js';
import { rpcError } from './json-rpc.js';
import { needsConsent, toolsFor, type PreparedTool } from './tools.js';

const CODE = 'insufficient_scope';
const NAMES = { claude: 'Claude', chatgpt: 'ChatGPT' } as const;

function sentence(caller: Caller): string {
  const client: ActingAssistant['client'] | undefined = caller.principal.assistant?.client;
  const where = client ? NAMES[client] : 'your assistant';
  return `This connection may only read. To allow changes to draft courses, connect again in ${where}.`;
}

const challengeOf = (caller: Caller): string =>
  `${caller.challenge}, error="${CODE}", error_description="${sentence(caller)}"`;

/** What a tool needs the person to have agreed to. ChatGPT asks for it only when a tool says so. */
export const securitySchemes = (writes: boolean) => [
  { type: 'oauth2', scopes: assistantScopes(writes) },
];

const refused = (caller: Caller, tool: string): void => {
  logToolCall(caller, { tool, status: 403, code: CODE });
};

/** ChatGPT reads the request to connect again in the answer of the tool, not in the HTTP status. */
export function askInResult(tool: PreparedTool, caller: Caller): CallToolResult {
  refused(caller, tool.route.mcp.name);
  return {
    isError: true,
    content: [{ type: 'text', text: sentence(caller) }],
    _meta: { 'mcp/www_authenticate': [challengeOf(caller)] },
  };
}

function calledTool(body: unknown): unknown {
  const { method, params } = (body ?? {}) as { method?: unknown; params?: { name?: unknown } };
  return method === 'tools/call' ? params?.name : undefined;
}

/**
 * The 403 with which the MCP specification has a client ask the person for more. Answers true when
 * it did. A tool's own answer is always a 200, so this comes before the SDK.
 */
export function refuseWithoutConsent(
  tools: readonly PreparedTool[],
  caller: Caller,
  body: unknown,
): boolean {
  const { principal, res } = caller;
  const name = calledTool(body);
  const tool = toolsFor(principal, tools).find(({ route }) => route.mcp.name === name);
  if (!tool || !needsConsent(principal, tool) || principal.assistant?.client === 'chatgpt') {
    return false;
  }
  refused(caller, tool.route.mcp.name);
  res.status(403).set('WWW-Authenticate', challengeOf(caller));
  res.json(rpcError(-32001, sentence(caller)));
  return true;
}
