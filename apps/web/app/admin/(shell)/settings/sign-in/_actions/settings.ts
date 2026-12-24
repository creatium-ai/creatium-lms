'use server';
import { SignInSettings, UpdateSignInSettings } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { reasonOf } from '../../../../../_api/admin-call';
import { callApi } from '../../../../../_api/call';

type Result =
  | { kind: 'saved'; settings: SignInSettings }
  | { kind: 'conflict' | 'refused' | 'invalid' | 'failed' | 'verification' };
export async function saveSettings(input: unknown): Promise<Result> {
  const parsed = UpdateSignInSettings.safeParse(input);
  if (!parsed.success) {
    return { kind: 'invalid' };
  }
  const result = await callApi({
    method: 'PATCH',
    path: '/admin/sign-in-settings',
    body: parsed.data,
    shape: SignInSettings,
  });
  if (result.ok) {
    revalidatePath('/admin/settings/sign-in');
    return { kind: 'saved', settings: result.data };
  }
  const { failure } = result;
  if (failure.status === 412 && failure.code === 'precondition_failed') {
    return { kind: 'verification' };
  }
  const { kind } = reasonOf(failure, 'PATCH');
  switch (kind) {
    case 'conflict':
    case 'invalid':
      return { kind };
    case 'forbidden':
    case 'account':
    case 'signed_out':
      return { kind: 'refused' };
    default:
      return { kind: 'failed' };
  }
}
