import {
  McpSettings,
  UpdateMcpSettings,
  type McpGroupMoves,
  type McpGroupSetting,
  type McpToolGroup,
} from '@open-lms/contracts';
import { getMcpSettings, updateMcpSettings, type Database } from '@open-lms/db';
import { allowedBy } from '../auth/assistant-grant.js';
import { ApiError } from '../errors.js';
import type { Api } from '../http/route.js';
import type { AssistantAccess } from '../mcp/access.js';
import { groupsWith } from '../mcp/catalog.js';
import { isAllowed } from '../mcp/tools.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const access = 'platform.manage';
const policy = peoplePolicy(access);
const path = '/admin/mcp';

type Saved = Omit<UpdateMcpSettings, 'groups'> & { groupsOff: McpToolGroup[] };

/** The groups this server has a tool of: all that an admin is shown. */
const groupsOf = (tools: Api['tools']) => groupsWith(tools.map(({ mcp }) => mcp.name));

const withSwitch = (tools: Api['tools'], groupsOff: readonly McpToolGroup[]): McpGroupSetting[] =>
  groupsOf(tools).map((group) => ({
    ...group,
    on: !groupsOff.includes(group.id),
  }));

// No page can have shown the switch of a group without a tool, so nobody asked for this.
function checkGroups(tools: Api['tools'], named: McpGroupMoves = []): void {
  const shown = new Set(groupsOf(tools).map(({ id }) => id));
  if (named.some(({ id }) => !shown.has(id))) {
    throw new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: 'body.groups', message: 'This server has no tool of a group you named' },
    ]);
  }
}

type Server = Pick<AssistantAccess, 'resource' | 'writes' | 'edits'>;

/** Report saved preferences separately from the installation's ability to serve MCP. */
const describer =
  (api: Api, server?: Server) =>
  ({ groupsOff, ...settings }: Saved): McpSettings => ({
    ...settings,
    serverEnabled: !!server,
    serverWrites: server?.writes ?? false,
    serverEdits: server?.edits ?? false,
    url: server?.resource ?? null,
    groups: withSwitch(
      // One that writes has a switch of its own, and stands here once that is on.
      api.tools.filter(({ mcp }) => isAllowed(mcp, server && allowedBy(settings, server))),
      groupsOff,
    ),
  });

export function registerMcpSettings(api: Api, db: () => Database, server?: Server): void {
  const describe = describer(api, server);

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
      if (!server) {
        throw new ApiError('forbidden', 'MCP is disabled on this server');
      }
      checkGroups(api.tools, body.groups);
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
