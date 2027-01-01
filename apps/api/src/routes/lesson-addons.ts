import { LessonAddons } from '@open-lms/contracts';
import { lessonAddons, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { type LtiContext } from '../lti/context.js';
import { toolsAreOff } from '../lti/opens-at.js';

/**
 * The kinds of lesson that the add-ons of the company bring, for who makes courses. One that is
 * stopped is there for the lessons it has. While tools are off, all of them are.
 */
export function registerLessonAddons(api: Api, db: () => Database, lti: () => LtiContext): void {
  api.route({
    method: 'get',
    path: '/lesson-addons',
    access: 'courses.manage',
    response: LessonAddons,
    handler: async ({ principal }) => {
      const listed = toolsAreOff(lti) ? [] : lti().addonHosts;
      const rows = await lessonAddons(db(), principal.organisationId, listed);
      return {
        items: rows.map(({ toolId, name, maker, icon, stopped }) => ({
          ...{ toolId, name, maker },
          ...(icon && { icon }),
          ...(stopped && { isStopped: true as const }),
        })),
      };
    },
  });
}
