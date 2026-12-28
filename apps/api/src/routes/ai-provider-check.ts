import {
  AiCheckResult,
  AiProviderBody,
  AiProviderParams,
  type AiProviderId,
} from '@open-lms/contracts';
import { aiKeyMoved, findAiKey, type Database } from '@open-lms/db';
import { ApiError } from '../errors.js';
import { type Log } from '../http/request-context.js';
import { type Api } from '../http/route.js';
import { seenOf } from '../http/seen.js';
import { attemptCap } from '../invites/attempts.js';
import { AiProviderError, callProvider } from '../modules/ai-provider/call.js';
import { boxOf, endpointFor, keyMoved, keyNeeded } from '../modules/ai-provider/input.js';
import { ownerOf, type AiProviders } from '../modules/ai-provider/settings.js';
import { type SecretBox } from '../modules/secrets/secret-box.js';

// The web app stops waiting for an answer after 8 seconds.
const CHECK_MS = 6000;
// The least OpenAI takes. A check needs the provider to say yes, not a full answer.
const CHECK_TOKENS = 16;
// For one company, as with the tests of its LTI tools.
const CHECKS = { most: 10, windowMs: 60_000 };

/**
 * The key to check: the one given, or the saved one, which only goes to its saved address. Neither
 * goes anywhere for a page that is out of date: its address or model may have been replaced.
 */
async function keyToCheck(
  db: Database,
  box: SecretBox,
  organisationId: string,
  asked: { provider: AiProviderId; endpoint: string | null; key?: string; seen?: Date | null },
): Promise<string> {
  const { provider, endpoint, key, seen } = asked;
  const saved = await findAiKey(db, organisationId, provider);
  if (aiKeyMoved(saved, seen)) {
    throw keyMoved();
  }
  if (key) {
    return key;
  }
  const opened = saved?.endpoint === endpoint ? box.open(saved, ownerOf(saved)) : undefined;
  if (opened === undefined) {
    throw keyNeeded();
  }
  return opened;
}

const tooManyChecks = (retryAfterMs: number) =>
  new ApiError('too_many_requests', 'Too many checks. Try again in a minute.', undefined, {
    retryAfterMs,
  });

async function resultOf(provider: AiProviderId, call: Promise<unknown>, log: Log) {
  try {
    await call;
    return { result: 'ok' } as const;
  } catch (err) {
    if (!(err instanceof AiProviderError)) {
      throw err;
    }
    const { reason, status } = err;
    log({ level: 'info', msg: 'ai provider check failed', provider, reason, status });
    return AiCheckResult.parse({ result: reason });
  }
}

/** Asks the provider for a word or two, so a wrong key or model is found while the admin is here. */
export function registerAiProviderCheck(api: Api, db: () => Database, ai: AiProviders): void {
  const checks = attemptCap(CHECKS);
  api.route({
    method: 'post',
    path: '/admin/ai-provider/:provider/check',
    access: 'platform.manage',
    params: AiProviderParams,
    body: AiProviderBody,
    response: AiCheckResult,
    errors: ['conflict', 'too_many_requests'],
    handler: async ({ principal, params: { provider }, body, log }) => {
      const box = boxOf(ai);
      const endpoint = endpointFor(provider, body);
      const seen = seenOf({ savedAt: body.seenChangedAt });
      const asked = { provider, endpoint, key: body.key, seen };
      const key = await keyToCheck(db(), box, principal.organisationId, asked);
      if (!checks.take(principal.organisationId)) {
        throw tooManyChecks(checks.waitMs(principal.organisationId));
      }
      const request = { model: body.model, key, endpoint, prompt: 'Say yes.' };
      const call = callProvider(
        provider,
        { ...request, maxTokens: CHECK_TOKENS },
        { timeoutMs: CHECK_MS, fetch: ai.fetch },
      );
      return resultOf(provider, call, log);
    },
  });
}
