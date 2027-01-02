import 'server-only';
import {
  AddLtiSharedCourse,
  ChangeLtiSharedCourse,
  LtiSharedCourseParams,
  type LtiSharedCourse,
} from '@open-lms/contracts';
import type { ApiFailure } from '../../../../../_api/admin-call';
import {
  addSharedCourse,
  changeSharedCourse,
  removeSharedCourse,
} from '../../../../../_api/lti-shared';
import type { ChangeReason } from '../../sign-in/_copy/reasons';
import { changed, reasonOf } from '../_actions/outcome';

export interface NotDone {
  kind: 'refused';
  reason: ChangeReason;
  requestId: string | null;
}
export type SharedResult =
  { kind: 'saved'; shared: LtiSharedCourse } | { kind: 'invalid' } | NotDone;
export type EndResult = { kind: 'removed' } | NotDone;

const FAILED: NotDone = { kind: 'refused', reason: 'failed', requestId: null };

function notDone(failure: ApiFailure): NotDone {
  if (failure.kind === 'conflict') {
    return { ...FAILED, reason: 'moved' };
  }
  const { reason, requestId } = reasonOf(failure);
  return reason === 'in_use' || reason === 'too_many' ? FAILED : { ...FAILED, reason, requestId };
}

const idOf = (id: unknown): string | null =>
  LtiSharedCourseParams.safeParse({ sharedId: id }).data?.sharedId ?? null;

export async function shareCourse(input: unknown): Promise<SharedResult> {
  const body = AddLtiSharedCourse.safeParse(input);
  if (!body.success) {
    return { kind: 'invalid' };
  }
  const answer = await addSharedCourse(body.data);
  if (!answer.ok) {
    return notDone(answer);
  }
  changed('course shared', answer.data.id);
  return { kind: 'saved', shared: answer.data };
}

export async function connectOtherLms(id: unknown, input: unknown): Promise<SharedResult> {
  const sharedId = idOf(id);
  const body = ChangeLtiSharedCourse.safeParse(input);
  if (sharedId === null || !body.success) {
    return sharedId === null ? FAILED : { kind: 'invalid' };
  }
  const answer = await changeSharedCourse(sharedId, body.data);
  if (!answer.ok) {
    return answer.kind === 'invalid' ? { kind: 'invalid' } : notDone(answer);
  }
  changed('shared course changed', sharedId);
  return { kind: 'saved', shared: answer.data };
}

export async function endSharing(id: unknown): Promise<EndResult> {
  const sharedId = idOf(id);
  if (sharedId === null) {
    return FAILED;
  }
  const answer = await removeSharedCourse(sharedId);
  if (!answer.ok) {
    return notDone(answer);
  }
  changed('sharing ended', sharedId);
  return { kind: 'removed' };
}
