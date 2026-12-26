'use server';

import { deleteMyGoogle } from '../_api/my-sign-in';

/** Ends the link of whoever makes the call. True once Google no longer opens their account. */
export async function disconnectGoogleAction(): Promise<boolean> {
  const answer = await deleteMyGoogle();
  return answer.ok && answer.data.google === undefined;
}
