'use server';

import { CHANGE_CUT_OFF, MyPasswordBody, type MySignIn } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import type { ApiFailure, ApiResult } from '../../../../_api/call';
import { reasonOf } from '../../../../_api/admin-call';
import { mayBeDone } from '../../../../_api/may-be-done';
import { deleteMyTwoStep, putMyPassword } from '../../../../_api/my-sign-in';
import { entryByKey } from '../../../_menu/menu';

export type ChangeProblem =
  | 'password'
  /** The last sign-in is too long ago for this change. */
  | 'sign_in_again'
  | 'not_allowed'
  | 'wait'
  | 'signed_out'
  /** No clear answer came, so it may or may not have been changed. */
  | 'unreachable'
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

/** The API got no answer to the change from the sign-in server, or the page none from the API. */
const noClearAnswer = (failure: ApiFailure, method: string): boolean =>
  failure.paths?.includes(CHANGE_CUT_OFF) === true || mayBeDone(reasonOf(failure, method));

const problemOf = (failure: ApiFailure, method: string): ChangeProblem =>
  PROBLEM[failure.code] ?? (noClearAnswer(failure, method) ? 'unreachable' : 'failed');

function outcomeOf(answer: ApiResult<MySignIn>, method: 'PUT' | 'DELETE'): ChangeResult {
  if (!answer.ok) {
    return { kind: problemOf(answer.failure, method) };
  }
  revalidatePath(entryByKey('account').path);
  return { kind: 'done', signIn: answer.data };
}

// Both are about the person whose session makes the call. The input is read as untrusted.

export async function savePasswordAction(input: unknown): Promise<ChangeResult> {
  const body = MyPasswordBody.safeParse(input);
  return body.success ? outcomeOf(await putMyPassword(body.data), 'PUT') : { kind: 'password' };
}

export async function turnOffTwoStepAction(): Promise<ChangeResult> {
  return outcomeOf(await deleteMyTwoStep(), 'DELETE');
}
