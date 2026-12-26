import { LtiToolChoices } from '@open-lms/contracts';
import { listLtiTools, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { toolsAreOff } from '../lti/opens-at.js';

/** For a course author choosing the tool a course launches. */
export function registerLtiToolChoices(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: '/lti-tools',
    access: 'courses.manage',
    response: LtiToolChoices,
    handler: async ({ principal }) => ({
      items: (await listLtiTools(db(), principal.organisationId)).map(({ id, name }) => ({
        id,
        name,
      })),
      isOff: toolsAreOff(lti),
    }),
  });
}
