import { type DraftChange } from '@open-lms/contracts';
import {
  type AssistedActor,
  type AuditActor,
  type KeepResult,
  keepWaitingChange,
} from '@open-lms/db';
import { type ApiError } from '../errors.js';
import { type By } from '../draft-courses/by.js';
import { readCourseNow } from '../draft-courses/course-now.js';
import { REFUSALS } from '../draft-courses/refusals.js';
import { noSuchCourse } from '../routes/course-shapes.js';
import { madeFrom } from './change-of.js';
import { NOT_KEPT } from './refusals.js';
import { showChange } from './show/index.js';

const MESSAGE =
  'This course is published, so nothing has changed yet and learners see no difference. The change waits in the LMS until a person who may change the course applies or discards it. Give the person the link';

const CHANGED = {
  details: REFUSALS.detailsChanged,
  outline: REFUSALS.modulesChanged,
  page: REFUSALS.pageChanged,
};

export const isAssisted = (actor: AuditActor): actor is AssistedActor => actor.via !== undefined;

function refused(
  status: Exclude<KeepResult['status'], 'waits'>,
  about: keyof typeof CHANGED,
): ApiError {
  if (status === 'changed') {
    return CHANGED[about]();
  }
  return status === 'not_found' ? noSuchCourse() : NOT_KEPT[status]();
}

/**
 * Keeps the change of a published course for a person to decide on. One that could not be applied
 * is refused now, while the assistant can still do something about it.
 */
export async function askForChange(by: By, actor: AssistedActor, change: DraftChange) {
  const { courseId } = change.params;
  const { after } = await showChange(by, await readCourseNow(by, courseId), change);
  if (Object.keys(after).length === 0) {
    throw NOT_KEPT.nothing_new();
  }
  const from = madeFrom(change);
  const kept = await keepWaitingChange(by.db, actor, { courseId, from, change });
  if (kept.status !== 'waits') {
    throw refused(kept.status, from.about);
  }
  const { id } = kept;
  const said = { change: change.kind, courseId, changeId: id, assistant: actor.via };
  by.log({ level: 'info', msg: 'course change waits', ...said });
  return { id, message: MESSAGE };
}
