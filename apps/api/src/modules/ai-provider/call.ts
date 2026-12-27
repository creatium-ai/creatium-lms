import { jsonWithin, textWithin, type AnswerLimits } from '@open-lms/connectors/read-answer';
import { type AiCheckResult, type AiProviderId } from '@open-lms/contracts';
import { TEXT_PROVIDERS, type TextRequest } from './providers.js';

type CallProblem = Exclude<AiCheckResult['result'], 'ok'>;
export type AiProblem =
  | CallProblem
  /** The provider answered, but refused, was cut short or wrote nothing. */
  | 'no_answer'
  /** No provider is in use, or this install may not call one. */
  | 'not_set_up'
  /** The install lost what opens the saved key. */
  | 'key_unreadable';

/**
 * Why there is no text. It has no cause and none of the provider's own words, which can repeat
 * part of the key.
 */
export class AiProviderError extends Error {
  constructor(
    readonly reason: AiProblem,
    readonly status?: number,
  ) {
    super(`AI provider: ${reason}`);
    this.name = 'AiProviderError';
  }
}

const REASONS: Readonly<Record<number, CallProblem>> = {
  401: 'key_refused',
  402: 'limit_reached',
  403: 'no_model_access',
  404: 'no_model_access',
  429: 'limit_reached',
};

// Google answers a wrong key with 400 and this reason instead of 401.
const GOOGLE_BAD_KEY = '"API_KEY_INVALID"';

/** The longest text that is asked for, 16,000 tokens, is about 100 KB. */
const MOST_BYTES = 4 * 1024 * 1024;

async function problemOf(response: Response, limits: AnswerLimits): Promise<CallProblem> {
  const known = REASONS[response.status];
  if (known) {
    return known;
  }
  if (response.status === 400) {
    const said = await textWithin(response, limits).catch(() => '');
    return said.includes(GOOGLE_BAD_KEY) ? 'key_refused' : 'not_accepted';
  }
  return response.status < 500 ? 'not_accepted' : 'unreachable';
}

/** One request to a provider: no retry, no redirect, and an end to the wait. */
export async function callProvider(
  provider: AiProviderId,
  input: TextRequest,
  { timeoutMs, fetch: send = fetch }: { timeoutMs: number; fetch?: typeof fetch },
): Promise<unknown> {
  const { url, headers, body } = TEXT_PROVIDERS[provider].request(input);
  const signal = AbortSignal.timeout(timeoutMs);
  let response: Response;
  try {
    response = await send(url, {
      method: 'POST',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      // A redirect would carry the key to an address nobody chose.
      redirect: 'error',
      signal,
    });
  } catch {
    throw new AiProviderError('unreachable');
  }
  const limits = { most: MOST_BYTES, signal };
  if (!response.ok) {
    throw new AiProviderError(await problemOf(response, limits), response.status);
  }
  return jsonWithin(response, limits).catch(() => {
    throw new AiProviderError('unreachable', response.status);
  });
}
