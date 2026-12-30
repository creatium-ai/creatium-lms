'use server';

import { CreateNotificationBody, NotificationParams } from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import {
  cancelNotification,
  createNotification,
  listNotifications,
} from '../../../../_api/notifications';
import { path } from './copy';

export async function listAction() {
  const answer = await listNotifications();
  return answer.ok ? answer.data : null;
}

export async function sendAction(input: unknown) {
  const draft = CreateNotificationBody.safeParse(input);
  if (!draft.success) {
    return { kind: 'invalid' } as const;
  }
  if (draft.data.sendAt && Date.parse(draft.data.sendAt) <= Date.now()) {
    return { kind: 'past' } as const;
  }
  const answer = await createNotification(draft.data);
  if (!answer.ok) {
    return answer.kind === 'not_found'
      ? { kind: answer.kind, paths: answer.paths }
      : { kind: answer.kind };
  }
  revalidatePath(path);
  return { kind: answer.data.state };
}

export async function cancelAction(id: unknown) {
  const parsed = NotificationParams.safeParse({ id });
  if (!parsed.success) {
    return false;
  }
  const result = await cancelNotification(parsed.data.id);
  // Not found means it went out already, so the list is old then too.
  if (result.ok || result.kind === 'not_found') {
    revalidatePath(path);
  }
  return result.ok;
}
