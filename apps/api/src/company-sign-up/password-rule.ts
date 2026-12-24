import { ApiError } from '../errors.js';
import { type SignInAccounts } from '../invites/accounts.js';
import { signInServerDown } from '../invites/refusals.js';

const KEEP_MS = 60_000;

export interface PasswordRule {
  /** For the page. Anyone can open it, so the sign-in server is asked at most once a minute. */
  isRequired(): Promise<boolean>;
  /** For the sign-up itself: asked afresh, and an error when a password is needed after all. */
  mayBeSkipped(): Promise<void>;
}

/** A password is needed wherever an account without one could not be signed in to. */
export function passwordRule(
  { byCode }: Pick<SignInAccounts, 'byCode'>,
  webOrigin: string,
  now: () => number = Date.now,
): PasswordRule {
  const ask = async (): Promise<boolean> =>
    byCode === undefined || !(await byCode.offered(webOrigin));
  let kept: { required: Promise<boolean>; until: number } | undefined;
  return {
    isRequired: () => {
      if (!kept || now() >= kept.until) {
        // Silence counts as "needed": nobody is offered a way in that may not work.
        kept = { required: ask().catch(() => true), until: now() + KEEP_MS };
      }
      return kept.required;
    },
    mayBeSkipped: async () => {
      const required = await ask().catch(() => {
        throw signInServerDown();
      });
      if (required) {
        throw new ApiError('validation_failed', 'Some of the input is not valid', [
          { path: 'body.password', message: 'Choose a password to continue.' },
        ]);
      }
    },
  };
}
