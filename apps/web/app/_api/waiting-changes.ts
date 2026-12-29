import 'server-only';
import { DecidedChange, WaitingChanges } from '@open-lms/contracts';
import { callAdminApi, type ApiResult } from './admin-call';

export type Decision = 'apply' | 'discard';

const at = (courseId: string): string => `/courses/${encodeURIComponent(courseId)}/waiting-changes`;

/** What assistants asked for in a published course, and nobody decided on yet. */
export const loadWaitingChanges = (courseId: string): Promise<ApiResult<WaitingChanges>> =>
  callAdminApi({ path: at(courseId), shape: WaitingChanges });

/** The answer says what became of the change, also when somebody else was first. */
export const decideOnChange = (
  courseId: string,
  changeId: string,
  decision: Decision,
): Promise<ApiResult<DecidedChange>> =>
  callAdminApi({
    method: 'POST',
    path: `${at(courseId)}/${encodeURIComponent(changeId)}/${decision}`,
    shape: DecidedChange,
  });
