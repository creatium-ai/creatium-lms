import { LtiToolChoices } from '@open-lms/contracts';
import { listLtiTools, toolsWithResults, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { toolsAreOff } from '../lti/opens-at.js';

async function choicesOf(db: Database, organisationId: string): Promise<LtiToolChoices['items']> {
  const [tools, withResults] = await Promise.all([
    listLtiTools(db, organisationId),
    toolsWithResults(db, organisationId),
  ]);
  return tools.map(({ id, name }) => ({ id, name, hasResults: withResults.has(id) }));
}

/** For a course author choosing the tool a course launches. */
export function registerLtiToolChoices(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: '/lti-tools',
    access: 'courses.manage',
    response: LtiToolChoices,
    handler: async ({ principal }) => ({
      items: await choicesOf(db(), principal.organisationId),
      isOff: toolsAreOff(lti),
    }),
  });
}
