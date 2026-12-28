import { jsonWithin, textWithin, type AnswerLimits } from '@open-lms/connectors/read-answer';
import { type AiCheckResult, type AiProviderId } from '@open-lms/contracts';
import { TEXT_PROVIDERS, type ProviderCall, type TextRequest } from './providers.js';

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

/** What a 400 says when nothing is wrong with the request itself. */
const SAID: readonly (readonly [string, CallProblem])[] = [
  // Google's answer to a wrong key, instead of 401.
  ['"API_KEY_INVALID"', 'key_refused'],
  // OpenAI's answer to a request for a picture when the account may spend no more.
  ['"billing_hard_limit_reached"', 'limit_reached'],
];

/** The longest text that is asked for, 16,000 tokens, is about 100 KB. */
const MOST_BYTES = 4 * 1024 * 1024;

async function problemOf(response: Response, limits: AnswerLimits): Promise<CallProblem> {
  const known = REASONS[response.status];
  if (known) {
    return known;
  }
  if (response.status === 400) {
    const said = await textWithin(response, limits).catch(() => '');
    return SAID.find(([words]) => said.includes(words))?.[1] ?? 'not_accepted';
  }
  return response.status < 500 ? 'not_accepted' : 'unreachable';
}

interface CallOptions {
  timeoutMs: number;
  maxAnswerBytes?: number;
  fetch?: typeof fetch;
}

/** One request to a provider: no retry, no redirect, and an end to the wait. */
export async function postToProvider(
  { url, headers, body }: ProviderCall,
  { timeoutMs, maxAnswerBytes = MOST_BYTES, fetch: send = fetch }: CallOptions,
): Promise<unknown> {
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
  return jsonWithin(response, { most: maxAnswerBytes, signal }).catch(() => {
    throw new AiProviderError('unreachable', response.status);
  });
}

/** Asks a provider for text. */
export const callProvider = (
  provider: AiProviderId,
  input: TextRequest,
  options: CallOptions,
): Promise<unknown> => postToProvider(TEXT_PROVIDERS[provider].request(input), options);
