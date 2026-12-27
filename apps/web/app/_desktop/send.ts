'use server';

import { DesktopLinkChoice, DesktopLinkResult } from '@open-lms/contracts';
import { callApi } from '../_api/call';
import { release } from './release';

export async function sendDesktopLink(admin: boolean): Promise<'sent' | 'limited' | 'failed'> {
  const body = DesktopLinkChoice.safeParse({ admin });
  if (!body.success || !release()) {
    return 'failed';
  }
  const answer = await callApi({
    method: 'POST',
    path: '/me/desktop-link',
    body: body.data,
    shape: DesktopLinkResult,
    timeoutMs: 15_000,
  });
  if (answer.ok) {
    return answer.data.sent ? 'sent' : 'failed';
  }
  return answer.failure.status === 429 && answer.failure.code === 'too_many_requests'
    ? 'limited'
    : 'failed';
}
