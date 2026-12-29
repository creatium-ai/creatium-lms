'use server';

import { deleteMyGoogle } from '../_api/my-sign-in';

export type GoogleDisconnect = 'gone' | 'failed' | 'unanswered';

/** Ends the link of whoever makes the call, distinguishing refusal from a lost answer. */
export async function disconnectGoogleAction(since: string): Promise<GoogleDisconnect> {
  const answer = await deleteMyGoogle(since);
  if (answer.ok) {
    return answer.data.google === undefined ? 'gone' : 'failed';
  }
  const { code } = answer.failure;
  return code === 'unreachable' || code === 'unexpected' ? 'unanswered' : 'failed';
}
