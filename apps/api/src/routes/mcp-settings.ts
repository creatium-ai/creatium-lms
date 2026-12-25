import {
  McpSettings,
  UpdateMcpSettings,
  type McpGroupSetting,
  type McpToolGroup,
} from '@open-lms/contracts';
import { getMcpSettings, updateMcpSettings, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import { groupsWith } from '../mcp/catalog.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const policy = peoplePolicy(access);
const path = '/admin/mcp';

type Saved = Omit<UpdateMcpSettings, 'groupsOff'> & { groupsOff: McpToolGroup[] };

const withSwitch = (tools: Api['tools'], groupsOff: readonly McpToolGroup[]): McpGroupSetting[] =>
  groupsWith(tools.map(({ mcp }) => mcp.name)).map((group) => ({
    ...group,
    on: !groupsOff.includes(group.id),
  }));

/** Report saved preferences separately from the installation's ability to serve MCP. */
export function registerMcpSettings(api: Api, db: () => Database, resource?: string): void {
  const describe = ({ groupsOff, ...settings }: Saved): McpSettings => ({
    ...settings,
    serverEnabled: !!resource,
    url: resource ?? null,
    groups: withSwitch(api.tools, groupsOff),
  });

  api.route({
    method: 'get',
    path,
    access,
    response: McpSettings,
    handler: async ({ principal }) =>
      describe(await getMcpSettings(db(), principal.organisationId)),
  });

  api.route({
    method: 'patch',
    path,
    access,
    body: UpdateMcpSettings,
    response: McpSettings,
    errors: ['forbidden', 'conflict'],
    handler: async ({ principal, requestId, body, log }) => {
      if (!resource) {
        throw new ApiError('forbidden', 'MCP is disabled on this server');
      }
      const result = await updateMcpSettings(db(), actorOf(principal, requestId), policy, body);
      if (result.status === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      if (result.status !== 'updated') {
        throw new ApiError('conflict', 'MCP settings changed. Reload and try again.');
      }
      const { version, groupsOff } = result.settings;
      log({ level: 'info', msg: 'mcp settings saved', version, groupsOff });
      return describe(result.settings);
    },
  });
}
