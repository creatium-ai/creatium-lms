import { ApiError } from '../errors.js';
import { type TokenClaims } from './token.js';

const NO_ACCOUNT = 'No account matches this sign-in. Ask an administrator to add you.';

// The caller hears little; the log line says which of the reasons it was, by subject, never email.
export function turnedAway(claims: TokenClaims): ApiError {
  const why = (reason: string): ErrorOptions => ({
    cause: new Error(`no account for subject ${claims.subject}: ${reason}`),
  });
  if (!claims.email) {
    return new ApiError('not_registered', NO_ACCOUNT, undefined, why('the token has no email'));
  }
  if (!claims.emailVerified) {
    return new ApiError(
      'email_not_verified',
      'Your email address is not verified yet. Verify it, then sign in again.',
      undefined,
      why('the email in the token is not verified'),
    );
  }
  return new ApiError(
    'not_registered',
    NO_ACCOUNT,
    undefined,
    why('nobody this sign-in may open an LMS as, and no single person waiting with the email'),
  );
}
