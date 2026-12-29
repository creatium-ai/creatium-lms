import { oneOf } from './audit-roles.js';
import { MCP_FIELDS, MCP_TOOL_GROUPS, type McpToolGroupName } from './schema/mcp-settings.js';

const CHANGED = [...MCP_FIELDS, 'tools'] as const;

/** Which switches a save moved, and by name which groups of tools it turned off and on. */
export interface McpSettingsChange {
  changed: (typeof CHANGED)[number][];
  toolsOff?: McpToolGroupName[];
  toolsOn?: McpToolGroupName[];
}

const groups = (names: readonly McpToolGroupName[]): McpToolGroupName[] =>
  names.map((name) => oneOf(MCP_TOOL_GROUPS, name, 'a group of tools'));

export const mcpSettingsChange = ({
  changed,
  toolsOff = [],
  toolsOn = [],
}: McpSettingsChange): McpSettingsChange => ({
  changed: changed.map((field) => oneOf(CHANGED, field, 'a changed field')),
  ...(toolsOff.length > 0 && { toolsOff: groups(toolsOff) }),
  ...(toolsOn.length > 0 && { toolsOn: groups(toolsOn) }),
});
