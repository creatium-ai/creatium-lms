import { McpConnection, McpProvider } from '@open-lms/contracts';
import {
  CompanyClosedError,
  findPersonBySubject,
  getMcpSettings,
  type Database,
} from '@open-lms/db';
import type { Express } from 'express';
import { allowedBy, assistantScopes } from '../auth/assistant-grant.js';
import type { Principal } from '../auth/principal.js';
import { signInOf } from '../auth/signed-in-at.js';
import type { Api } from '../http/route.js';
import type { AssistantAccess } from './access.js';
import { groupsWith } from './catalog.js';
import { isOffered } from './tools.js';

const PATH = '/.well-known/oauth-protected-resource/mcp';

// An assistant opens the first LMS an account was tied to. Offered in another one, it would show
// the wrong company.
async function assistantsOpenThis(db: Database, principal: Principal): Promise<boolean> {
  const { subject, every } = signInOf(principal) ?? {};
  // Through a company's own service an assistant opens that company, as the page does.
  if (subject === undefined || !every) {
    return true;
  }
  // The first one may be closed, which is no answer either.
  const first = await findPersonBySubject(db, subject).catch((error: unknown) => {
    if (error instanceof CompanyClosedError) {
      return undefined;
    }
    throw error;
  });
  return first?.id === principal.id;
}

export function registerConnection(api: Api, db: () => Database, access?: AssistantAccess): void {
  api.route({
    method: 'get',
    path: '/me/mcp-connection',
    access: 'signed-in',
    response: McpConnection,
    handler: async ({ principal }) => {
      if (!access || !(await assistantsOpenThis(db(), principal))) {
        return { enabled: false, url: null, providers: [], groups: [] };
      }
      const settings = await getMcpSettings(db(), principal.organisationId);
      const providers = settings.enabled ? McpProvider.options.filter((key) => settings[key]) : [];
      const enabled = providers.length > 0;
      const asked = { ...principal, toolsOff: settings.groupsOff };
      const may = allowedBy(settings, access);
      const offered = enabled ? api.tools.filter((tool) => isOffered(asked, tool, may)) : [];
      const groups = groupsWith(offered.map(({ mcp }) => mcp.name));
      const writes = offered.some(({ mcp }) => mcp.writes === 'edit');
      return { enabled, url: enabled ? access.resource : null, providers, writes, groups };
    },
  });
}

export function mountDiscovery(app: Express, access: AssistantAccess): string {
  const { name, resource, issuer } = access;
  const scopes = assistantScopes(access);
  app.get(PATH, (_req, res) => {
    res.set('Cache-Control', 'no-store').json({
      resource,
      resource_name: name,
      authorization_servers: [issuer],
      scopes_supported: scopes,
      bearer_methods_supported: ['header'],
    });
  });
  const metadata = new URL(PATH, resource).href;
  return `Bearer resource_metadata="${metadata}", scope="${scopes.join(' ')}"`;
}
