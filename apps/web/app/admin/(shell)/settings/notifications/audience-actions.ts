'use server';
import {
  NotificationParams,
  NotificationPeopleQuery,
  NotificationReachBody,
  RenameNotificationGroup,
  SaveNotificationGroup,
} from '@open-lms/contracts';
import { revalidatePath } from 'next/cache';
import * as api from '../../../../_api/notifications';
import { path, errors } from './copy';

export async function peopleAction(input: unknown) {
  const q = NotificationPeopleQuery.safeParse(input);
  if (!q.success) {
    return null;
  }
  const answer = await api.notificationPeople(q.data);
  return answer.ok ? answer.data : null;
}
export async function reachAction(input: unknown) {
  const body = NotificationReachBody.safeParse(input);
  if (!body.success) {
    return null;
  }
  const answer = await api.notificationReach(body.data);
  return answer.ok ? answer.data : null;
}
export async function groupsAction() {
  const answer = await api.notificationGroups();
  return answer.ok ? answer.data.items : null;
}
export async function groupAction(input: unknown, id?: string) {
  const change = RenameNotificationGroup.extend({ id: NotificationParams.shape.id });
  const update = change.safeParse({ name: typeof input === 'string' ? input : undefined, id });
  const save = SaveNotificationGroup.safeParse(input);
  if (update.success) {
    return api.renameGroup(update.data.id, update.data.name);
  }
  if (save.success) {
    return api.saveGroup(save.data);
  }
  return { ok: false, kind: 'invalid' } as const;
}
export async function deleteGroupAction(id: string) {
  if (!NotificationParams.safeParse({ id }).success) {
    return false;
  }
  return (await api.deleteGroup(id)).ok;
}
export async function resultAction(id: string) {
  if (!NotificationParams.safeParse({ id }).success) {
    return null;
  }
  const answer = await api.notificationResult(id);
  return answer.ok ? answer.data : null;
}
export async function remindAction(id: string) {
  if (!NotificationParams.safeParse({ id }).success) {
    return 'Check the notification.';
  }
  const answer = await api.remind(id);
  const problem = answer.ok ? null : errors[answer.kind];
  if (problem) {
    return problem;
  }
  revalidatePath(path);
  return answer.ok ? null : 'Could not send a reminder. Check the notification list.';
}
