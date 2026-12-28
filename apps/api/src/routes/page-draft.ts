import { PageDraft, PageDraftBody, PageDraftStatus } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Api } from '../http/route.js';
import { attemptCap } from '../invites/attempts.js';
import { AiProviderError } from '../modules/ai-provider/call.js';
import { canGenerateText, generateText } from '../modules/ai-provider/generate-text.js';
import { type AiProviders } from '../modules/ai-provider/settings.js';

const PATH = '/page-draft';
const ACCESS = 'courses.manage';
const SYSTEM =
  'Write a short lesson on the given topic in the language of the topic. ' +
  'Explain one idea, give a concrete example and end with a practice question. ' +
  'Use plain text paragraphs separated by blank lines. Omit the title and any markup.';

function draftOf(text: string): PageDraft {
  if (text.length > 12_000) {
    throw new AiProviderError('no_answer');
  }
  const paragraphs = text
    .split(/[\r\n]+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const result = PageDraft.safeParse({ paragraphs });
  if (!result.success) {
    throw new AiProviderError('no_answer');
  }
  return result.data;
}

async function propose(db: Database, ai: AiProviders, organisationId: string, topic: string) {
  const input = { system: SYSTEM, prompt: topic, maxTokens: 4096 };
  const { text } = await generateText({ db, ai }, organisationId, input);
  return draftOf(text);
}

/** Nothing is written here. Accepted text goes through the editor's normal save. */
export function registerPageDraft(api: Api, db: () => Database, ai: AiProviders): void {
  const attempts = attemptCap({ most: 10, windowMs: 60_000 });
  api.route({
    method: 'get',
    path: PATH,
    access: ACCESS,
    response: PageDraftStatus,
    handler: async ({ principal }) => ({
      available: await canGenerateText({ db: db(), ai }, principal.organisationId),
    }),
  });
  api.route({
    method: 'post',
    path: PATH,
    access: ACCESS,
    body: PageDraftBody,
    response: PageDraft,
    errors: ['conflict', 'provider_unavailable', 'too_many_requests'],
    handler: async ({ principal: { organisationId }, body, log }) => {
      if (!attempts.take(organisationId)) {
        throw new ApiError('too_many_requests', 'Try again in a minute.', undefined, {
          retryAfterMs: attempts.waitMs(organisationId),
        });
      }
      try {
        return await propose(db(), ai, organisationId, body.topic);
      } catch (error) {
        if (!(error instanceof AiProviderError)) {
          throw error;
        }
        const { reason } = error;
        log({ level: 'info', msg: 'lesson draft failed', reason });
        if (reason === 'not_set_up' || reason === 'key_unreadable') {
          throw new ApiError('conflict', 'AI drafting is not set up.');
        }
        throw new ApiError('provider_unavailable', 'The provider could not draft this lesson.');
      }
    },
  });
}
