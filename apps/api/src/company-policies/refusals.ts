import { COMPANY_POLICY_LIMITS, SAY_ACCEPT_AGAIN } from '@open-lms/contracts';
import { type CompanyPolicyRefusal } from '@open-lms/db';
import { ApiError } from '../errors.js';

const conflict = (message: string, path?: string) => (): ApiError =>
  new ApiError('conflict', message, path === undefined ? undefined : [{ path, message }]);
const SAY = 'Say whether people have to accept this version again';

/** What each refusal of the database is as an answer. */
export const REFUSALS: Record<CompanyPolicyRefusal, () => ApiError> = {
  not_allowed: () => new ApiError('forbidden', 'You are not allowed to do this'),
  not_found: () => new ApiError('not_found', 'There is no such policy'),
  too_many: conflict(`You can have up to ${COMPANY_POLICY_LIMITS.policies} policies`, 'limit'),
  made_otherwise: conflict('This policy was made already, but not like this', 'body.key'),
  changed: conflict('Someone else changed this policy, so nothing was saved', 'body.revision'),
  published: conflict('A policy that was published cannot be deleted', 'version'),
  draft: conflict('Only a policy that was published can be stopped', 'version'),
  stopped: conflict('This policy is no longer used, so it cannot be changed', 'stoppedAt'),
  say_accept_again: () =>
    new ApiError('validation_failed', 'Some of the input is not valid', [
      { path: SAY_ACCEPT_AGAIN, message: SAY },
    ]),
  busy: conflict('Someone else is changing the policies right now. Try again.'),
};

export const noSuchPolicy = REFUSALS.not_found;
