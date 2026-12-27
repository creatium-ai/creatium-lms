import { z } from 'zod';
import { ConnectorError } from './types.js';

// Most name it `error`, as OAuth says. Notion names it `code`.
const Refusal = z
  .object({ error: z.string().optional(), code: z.string().optional() })
  .transform(({ error, code }) => error ?? code);
// The sign-in is refused, not the app. Not every provider says so with `invalid_grant`.
const NOT_THEIRS: ReadonlySet<unknown> = new Set([
  'invalid_grant',
  // GitHub
  'bad_refresh_token',
  'bad_verification_code',
  // HubSpot, in `status`. Its `error` is `invalid_request`.
  'BAD_REFRESH_TOKEN',
  'BAD_AUTH_CODE',
  // Atlassian, in `error_description`. Its `error` can be the one for a refused app.
  'refresh_token is invalid',
  'authorization_code is invalid',
]);
const Said = z.object({
  error: z.unknown().optional(),
  code: z.unknown().optional(),
  status: z.unknown().optional(),
  error_description: z.unknown().optional(),
});
// The provider does not know the app, or not with this secret. Only words that can mean nothing else:
// a right app must never be taken for a wrong one.
const NO_SUCH_APP: ReadonlySet<unknown> = new Set([
  'invalid_client',
  // Salesforce
  'invalid_client_id',
  // GitHub, for a wrong secret and for a wrong ID
  'incorrect_client_credentials',
  'Not Found',
]);
const isSignInRefused = (json: unknown) =>
  Object.values(Said.safeParse(json).data ?? {}).some((word) => NOT_THEIRS.has(word));

/** The word a provider refuses with, if it did. */
export const refusalOf = (json: unknown) => Refusal.safeParse(json).data;

/** Whether the provider clearly says that it does not know the app. */
export const isAppUnknown = (json: unknown): boolean =>
  NO_SUCH_APP.has(Said.safeParse(json).data?.error);

// A refusal that is not about the person's own sign-in is about the app.
export function failureOf(status: number, json: unknown): ConnectorError {
  if (status >= 500 || status === 429) {
    return new ConnectorError('unavailable');
  }
  return new ConnectorError(isSignInRefused(json) ? 'key_refused' : 'app_refused');
}
