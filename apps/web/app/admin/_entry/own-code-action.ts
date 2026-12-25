'use server';

import { putMyTwoStep } from '../../_api/my-sign-in';

/** About the person whose session makes the call, and nobody else. True once it is done. */
export async function countMyCodeAction(): Promise<boolean> {
  return (await putMyTwoStep()).ok;
}
