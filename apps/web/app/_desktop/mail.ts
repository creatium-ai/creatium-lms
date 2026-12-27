import 'server-only';
import { DesktopLinkAccess } from '@open-lms/contracts';
import { callApi } from '../_api/call';
import { release } from './release';

export async function canEmailLink(admin: boolean): Promise<boolean> {
  if (!release()) {
    return false;
  }
  const answer = await callApi({
    method: 'GET',
    path: '/me/desktop-link',
    shape: DesktopLinkAccess,
  });
  return answer.ok && (admin ? answer.data.admin : answer.data.learner);
}
