import { type CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { assistantScopes, type Changes } from '../auth/assistant-grant.js';
import { type Caller } from './caller.js';
import { logToolCall } from './events.js';
import { rpcError } from './json-rpc.js';
import { answering, needsConsent, type PreparedTool } from './tools.js';

const CODE = 'insufficient_scope';
const NAMES = { claude: 'Claude', chatgpt: 'ChatGPT' } as const;

const MISSING = { create: 'make new draft courses', edit: 'change draft courses' } as const;

type Writes = PreparedTool['route']['mcp']['writes'];
const needs = (writes: Writes): Changes => ({ writes: writes === true, edits: writes === 'edit' });

function sentence({ principal }: Caller, { route }: PreparedTool): string {
  const client = principal.assistant?.client;
  const where = client ? NAMES[client] : 'your assistant';
  const what = route.mcp.writes === 'edit' ? MISSING.edit : MISSING.create;
  return `This connection may not ${what}. To allow it, connect again in ${where}.`;
}

/** What they agreed to and what this tool needs, so that nobody is asked for more than they want. */
function scopesFor({ principal: { assistant } }: Caller, { route }: PreparedTool): string {
  const { writes, edits } = needs(route.mcp.writes);
  return assistantScopes({
    writes: writes || assistant?.mayWrite === true,
    edits: edits || assistant?.mayEdit === true,
  }).join(' ');
}

const challengeOf = (caller: Caller, tool: PreparedTool): string =>
  caller.challenge.replace(/scope="[^"]*"/, `scope="${scopesFor(caller, tool)}"`) +
  `, error="${CODE}", error_description="${sentence(caller, tool)}"`;

/** What a tool needs the person to have agreed to. ChatGPT asks for it only when a tool says so. */
export const securitySchemes = (writes: Writes) => [
  { type: 'oauth2', scopes: assistantScopes(needs(writes)) },
];

const refused = (caller: Caller, tool: string): void => {
  logToolCall(caller, { tool, status: 403, code: CODE });
};

/** ChatGPT reads the request to connect again in the answer of the tool, not in the HTTP status. */
export function askInResult(tool: PreparedTool, caller: Caller): CallToolResult {
  refused(caller, tool.route.mcp.name);
  return {
    isError: true,
    content: [{ type: 'text', text: sentence(caller, tool) }],
    _meta: { 'mcp/www_authenticate': [challengeOf(caller, tool)] },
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
  const tool = answering(principal, tools).find(({ route }) => route.mcp.name === name);
  if (!tool || !needsConsent(principal, tool) || principal.assistant?.client === 'chatgpt') {
    return false;
  }
  refused(caller, tool.route.mcp.name);
  res.status(403).set('WWW-Authenticate', challengeOf(caller, tool));
  res.json(rpcError(-32001, sentence(caller, tool)));
  return true;
}
