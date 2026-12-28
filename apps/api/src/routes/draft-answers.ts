import { ChangeWaits } from '@open-lms/contracts';
import { type Database } from '@open-lms/db';
import { z, type ZodObject } from 'zod';
import { applyDraftChange } from '../draft-courses/apply.js';
import { type By, type ChangeKind, type ChangeOf } from '../draft-courses/by.js';
import { CourseIsPublished } from '../draft-courses/refusals.js';
import { type LtiContext } from '../lti/context.js';
import { actorOf } from '../people/answer.js';
import { askForChange, isAssisted } from '../waiting-changes/ask.js';
import { courseLink } from './managed-course-tools.js';

export interface DraftNeeds {
  db: () => Database;
  lti: () => LtiContext;
  webOrigin: string | undefined;
}

/** What a tool answers for a draft, or that the change waits. */
export const orWaits = <Changed extends ZodObject>(changed: Changed) =>
  z.union([changed, ChangeWaits]);

/**
 * Carries a change out for the person who asked, and says where they can look at it. In a published
 * course an assistant's change waits for a person instead.
 */
export const answerTo =
  ({ db, lti, webOrigin }: DraftNeeds) =>
  async <Kind extends ChangeKind>(
    { principal, requestId, log }: Pick<By, 'principal' | 'requestId' | 'log'>,
    change: ChangeOf<Kind> & { kind: Kind },
  ) => {
    const by = { db: db(), principal, requestId, log, lti };
    const { courseId } = change.params;
    const link = courseLink(webOrigin, courseId);
    try {
      return { courseId, link, ...(await applyDraftChange<Kind>(by, change)) };
    } catch (fault) {
      const actor = actorOf(principal, requestId);
      if (!(fault instanceof CourseIsPublished) || !isAssisted(actor)) {
        throw fault;
      }
      return { courseId, link, waiting: await askForChange(by, actor, change) };
    }
  };
export type Answer = ReturnType<typeof answerTo>;
