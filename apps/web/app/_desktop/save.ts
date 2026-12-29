'use server';

import { Brand, DesktopChoice } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import { callAdminApi } from '../_api/admin-call';
import { readBrandToEdit } from '../_api/brand';
import { ADMIN_DOWNLOADS } from './links';
import { release } from './release';

function refreshSettings() {
  revalidatePath('/settings', 'layout');
  revalidatePath(ADMIN_DOWNLOADS);
}

export async function readVisibility() {
  const answer = await readBrandToEdit();
  if (!answer.ok) {
    return null;
  }
  refreshSettings();
  return Boolean(answer.data.desktopApp);
}

// A missing or unreadable reply leaves the outcome unknown.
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
  if (!answer.ok) {
    return ['unavailable', 'unreadable', 'error'].includes(answer.kind) ? null : false;
  }
  if (Boolean(answer.data.desktopApp) !== visible) {
    return false;
  }
  refreshSettings();
  return true;
}
