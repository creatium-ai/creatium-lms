import { ItemParams, PageDoc, PageExplanation } from '@open-lms/contracts';
import { type Database, findMyItemPage } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap, type AttemptCap } from '../invites/attempts.js';
import { type AiProviders } from '../modules/ai-provider/settings.js';
import { noText } from '../modules/ai-provider/text-answer.js';
import { explain, mayExplain, textToExplain } from '../page-explanation/explain.js';
import { noSuchPage } from './lesson-pages.js';

const MINUTE_MS = 60_000;
/** Each one is billed to the company, so neither a person nor a company gets any number of them. */
const PER_PERSON = { most: 10, windowMs: 10 * MINUTE_MS };
const PER_COMPANY = { most: 300, windowMs: 60 * MINUTE_MS };

const NOT_SET_UP = 'Explaining lessons is not set up.';

function take(cap: AttemptCap, key: string): void {
  if (!cap.take(key)) {
    throw new ApiError('too_many_requests', 'Try again in a few minutes.', undefined, {
      retryAfterMs: cap.waitMs(key),
    });
  }
}

/** For a learner: what a written lesson says, in short. Only one they can open now. */
export function registerPageExplanation(api: Api, db: () => Database, ai: AiProviders): void {
  const people = attemptCap(PER_PERSON);
  const companies = attemptCap(PER_COMPANY);
  api.route({
    method: 'post',
    path: '/me/courses/:courseId/items/:itemId/explanation',
    access: 'signed-in',
    params: ItemParams,
    response: PageExplanation,
    errors: ['not_found', 'conflict', 'provider_unavailable', 'too_many_requests'],
    handler: async ({ principal: { organisationId, id: userId }, params, log }) => {
      const page = await findMyItemPage(db(), { organisationId, userId, ...params });
      if (!page) {
        throw noSuchPage();
      }
      const text = textToExplain(PageDoc.parse(page.doc));
      if (text === undefined) {
        throw new ApiError('conflict', 'This lesson cannot be explained in short.');
      }
      if (!(await mayExplain({ db: db(), ai }, organisationId))) {
        throw new ApiError('conflict', NOT_SET_UP);
      }
      take(people, userId);
      take(companies, organisationId);
      try {
        return await explain({ db: db(), ai }, organisationId, text);
      } catch (error) {
        throw noText(error, log, {
          msg: 'lesson not explained',
          notSetUp: NOT_SET_UP,
          failed: 'The provider could not explain this lesson.',
        });
      }
    },
  });
}
