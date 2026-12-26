import { type CourseEmails } from '@open-lms/contracts';
import { ApiError } from '../errors.js';
import { type InviteSetup } from '../invites/setup.js';

export type SendSetup = Pick<InviteSetup, 'mailer' | 'webOrigin'>;

/** Why this LMS cannot send the emails that a company turns on, or nothing. */
export function sendProblem({ mailer, webOrigin }: SendSetup): CourseEmails['problem'] {
  if (!mailer.configured) {
    return 'no_email';
  }
  return webOrigin === undefined ? 'no_web_address' : null;
}

export function checkCanSend(setup: SendSetup): void {
  const problem = sendProblem(setup);
  if (problem) {
    throw new ApiError('conflict', 'This LMS cannot send these emails yet', [
      { path: 'problem', message: problem },
    ]);
  }
}
