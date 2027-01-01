import { randomUUID } from 'node:crypto';
import {
  type AuditActor,
  type CourseRow,
  type Database,
  fromFileId,
  madeBefore,
} from '@open-lms/db';
import { ApiError } from '../errors.js';

/** The course of this key was made, and somebody deleted it since. */
export function deletedSince(): ApiError {
  const message = 'The course that was made from this file has been deleted';
  return new ApiError('conflict', message, [{ path: 'query.key', message }]);
}

/** Whether the course of this key is there, as after an answer that was lost. */
export async function isMadeWith(db: Database, actor: AuditActor, key?: string): Promise<boolean> {
  const before =
    key === undefined
      ? undefined
      : await madeBefore(db, actor.organisationId, fromFileId(actor, key));
  return before !== undefined && before !== 'deleted';
}

/** The id of the course to be made, and the course itself when it was made with this key before. */
export async function idOfTry(
  db: Database,
  actor: AuditActor,
  key?: string,
): Promise<{ id: string; before?: CourseRow }> {
  if (key === undefined) {
    return { id: randomUUID() };
  }
  const id = fromFileId(actor, key);
  const before = await madeBefore(db, actor.organisationId, id);
  if (before === 'deleted') {
    throw deletedSince();
  }
  return { id, before };
}
