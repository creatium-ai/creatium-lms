import { type Database } from '@open-lms/db';
import { applyDraftChange } from '../draft-courses/apply.js';
import { type By, type ChangeKind, type ChangeOf } from '../draft-courses/by.js';
import { type LtiContext } from '../lti/context.js';
import { courseLink } from './managed-course-tools.js';

export interface DraftNeeds {
  db: () => Database;
  lti: () => LtiContext;
  webOrigin: string | undefined;
}

/** Carries a change out for the person who asked, and says where they can look at it. */
export const answerTo =
  ({ db, lti, webOrigin }: DraftNeeds) =>
  async <Kind extends ChangeKind>(
    { principal, requestId, log }: Pick<By, 'principal' | 'requestId' | 'log'>,
    change: ChangeOf<Kind> & { kind: Kind },
  ) => {
    const by = { db: db(), principal, requestId, log, lti };
    const { courseId } = change.params;
    const made = await applyDraftChange<Kind>(by, change);
    return { courseId, link: courseLink(webOrigin, courseId), ...made };
  };
export type Answer = ReturnType<typeof answerTo>;
