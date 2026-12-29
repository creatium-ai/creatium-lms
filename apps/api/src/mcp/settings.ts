import { type LogEntry } from '../http/request-context.js';

type Env = Record<string, string | undefined>;

// Off unless asked for: an air-gapped install must not open a door to outside assistants by
// default, and a typo must not open it either.
export const mcpEnabled = (env: Env): boolean => env.MCP_ENABLED === 'true';

/** Off unless asked for, apart from reading: turning /mcp on must not let assistants write. */
export const mcpWriteEnabled = (env: Env): boolean => env.MCP_WRITE_ENABLED === 'true';

const asksForEdits = (env: Env): boolean => env.MCP_EDIT_ENABLED === 'true';

/**
 * A switch of its own beside the one for new drafts. It lists one more scope, and Keycloak refuses
 * every sign-in for a scope its client lacks: an install turns it on once it registered that scope.
 */
export const mcpEditEnabled = (env: Env): boolean => mcpWriteEnabled(env) && asksForEdits(env);

/** Turned on without the switch it stands beside. */
export const mcpEditIgnored = (env: Env): boolean => asksForEdits(env) && !mcpWriteEnabled(env);

// Assistants name the connector after this. Without it they make a name out of the address.
// "LMS" sets it apart from the organisation's other connectors.
export function connectorName(env: Env): string {
  const name = env.LMS_NAME?.trim() || 'Your LMS';
  return /\bLMS$/i.test(name) ? name : `${name} LMS`;
}

/** The one start-up line that says whether /mcp is served. */
export const mcpSwitchLine = (enabled: boolean): LogEntry => ({
  level: 'info',
  msg: enabled ? 'mcp endpoint on at /mcp' : 'mcp endpoint off',
  mcpEnabled: enabled,
});

/** The browser origins /mcp answers. Empty refuses every request that carries an Origin. */
export const mcpAllowedOrigins = (env: Env): string[] =>
  (env.MCP_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin !== '');
