import { LessonExplanations, LessonExplanationsBody } from '@open-lms/contracts';
import { lessonsAreExplained, setLessonsExplained, type Database } from '@open-lms/db';
import { type Api } from '../http/route.js';
import { canGenerateText } from '../modules/ai-provider/generate-text.js';
import { type AiProviders } from '../modules/ai-provider/settings.js';
import { actorOf, refusalOf } from '../people/answer.js';
import { peoplePolicy } from '../people/policy.js';

const PATH = '/admin/lesson-explanations';
const ACCESS = 'platform.manage';
const policy = peoplePolicy(ACCESS);

/** An admin's switch: whether learners may have a written lesson explained. */
export function registerLessonExplanations(api: Api, db: () => Database, ai: AiProviders): void {
  const settingsOf = async (organisationId: string): Promise<LessonExplanations> => ({
    forLearners: await lessonsAreExplained(db(), organisationId),
    available: await canGenerateText({ db: db(), ai }, organisationId),
  });
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: LessonExplanations,
    handler: ({ principal }) => settingsOf(principal.organisationId),
  });
  api.route({
    method: 'put',
    path: PATH,
    access: ACCESS,
    body: LessonExplanationsBody,
    response: LessonExplanations,
    handler: async ({ principal, requestId, body: { forLearners } }) => {
      const actor = actorOf(principal, requestId);
      if ((await setLessonsExplained(db(), actor, policy, forLearners)) === 'not_allowed') {
        throw refusalOf('not_allowed');
      }
      return settingsOf(principal.organisationId);
    },
  });
}
