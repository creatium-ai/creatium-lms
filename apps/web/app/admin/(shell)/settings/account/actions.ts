'use server';

import { MyPasswordBody, type MySignIn } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../_api/call';
import { deleteMyTwoStep, putMyPassword } from '../../../../_api/my-sign-in';
import { entryByKey } from '../../../_menu/menu';

export type ChangeProblem =
  | 'password'
  /** The last sign-in is too long ago for this change. */
  | 'sign_in_again'
  | 'not_allowed'
  | 'wait'
  | 'signed_out'
  | 'failed';
export type ChangeResult = { kind: 'done'; signIn: MySignIn } | { kind: ChangeProblem };

const PROBLEM: Readonly<Partial<Record<ApiFailure['code'], ChangeProblem>>> = {
  validation_failed: 'password',
  sign_in_again: 'sign_in_again',
  conflict: 'not_allowed',
  forbidden: 'not_allowed',
  too_many_requests: 'wait',
  unauthenticated: 'signed_out',
};

function outcomeOf(answer: ApiResult<MySignIn>): ChangeResult {
  if (!answer.ok) {
    return { kind: PROBLEM[answer.failure.code] ?? 'failed' };
  }
  revalidatePath(entryByKey('account').path);
  return { kind: 'done', signIn: answer.data };
}

// Both are about the person whose session makes the call. The input is read as untrusted.

export async function savePasswordAction(input: unknown): Promise<ChangeResult> {
  const body = MyPasswordBody.safeParse(input);
  return body.success ? outcomeOf(await putMyPassword(body.data)) : { kind: 'password' };
}

export async function turnOffTwoStepAction(): Promise<ChangeResult> {
  return outcomeOf(await deleteMyTwoStep());
}
