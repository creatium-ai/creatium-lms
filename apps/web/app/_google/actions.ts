'use server';

import { reasonOf } from '../_api/admin-call';
import { mayBeDone } from '../_api/may-be-done';
import { deleteMyGoogle } from '../_api/my-sign-in';

export interface Disconnected {
  /** `done` once Google no longer opens the account. `unreachable`: no answer says whether it does. */
  kind: 'done' | 'unreachable' | 'failed';
}

/** Ends the link of whoever makes the call. */
export async function disconnectGoogleAction(): Promise<Disconnected> {
  const answer = await deleteMyGoogle();
  if (answer.ok) {
    return { kind: answer.data.google === undefined ? 'done' : 'failed' };
  }
  return { kind: mayBeDone(reasonOf(answer.failure, 'DELETE')) ? 'unreachable' : 'failed' };
}
