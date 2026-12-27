'use server';

import { Brand, DesktopChoice } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { callAdminApi } from '../_api/admin-call';
import { release } from './release';

export async function changeVisibility(visible: boolean) {
  const body = DesktopChoice.safeParse({ visible });
  if (!body.success || !release()) {
    return false;
  }
  const answer = await callAdminApi({
    method: 'PUT',
    path: '/admin/desktop-app',
    body: body.data,
    shape: Brand,
  });
  if (!answer.ok || Boolean(answer.data.desktopApp) !== visible) {
    return false;
  }
  revalidatePath('/settings', 'layout');
  revalidatePath('/admin/settings/general/desktop');
  return true;
}
