import { McpToolGroup } from '@open-lms/contracts';
import { TOOL_GROUPS } from '../../../../../_mcp/tool-groups.data';

/** The id itself for a group that a newer API knows and this page doesn't. */
function nameOf(id: string): string {
  const group = McpToolGroup.safeParse(id);
  return group.success ? TOOL_GROUPS[group.data].name : id;
}
const named = (groups: string[]): string => groups.map(nameOf).join('; ');

/** Which groups an admin turned off and on in the settings of Claude and ChatGPT. */
export const TOOL_GROUP_DETAILS: Readonly<Record<string, (value: string[]) => string>> = {
  toolsOff: (groups) => `Turned off: ${named(groups)}`,
  toolsOn: (groups) => `Turned on: ${named(groups)}`,
};
