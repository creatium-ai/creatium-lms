import type { LessonOpening } from '@open-lms/contracts';
import type { Opening } from '@open-lms/db';

/** When a lesson or a module opens, as an author reads it. Nothing when it always is. */
export function shownOpening({ opensAt, opensAfterDays }: Partial<Opening>): {
  opens?: LessonOpening;
} {
  if (opensAt) {
    return { opens: { at: opensAt.toISOString() } };
  }
  return typeof opensAfterDays === 'number' ? { opens: { afterDays: opensAfterDays } } : {};
}

/** What an author set on a lesson or a module. Left out while it is as it always was. */
export const shownMarks = ({
  optional,
  hidden,
  ...opening
}: Partial<Opening> & { optional?: boolean; hidden?: boolean }) => ({
  ...(optional && { optional }),
  ...(hidden && { hidden }),
  ...shownOpening(opening),
});

/** As the database keeps what was sent. Left out, it stays as it is; null, it opens at once. */
export function sentOpening(opens: LessonOpening | null | undefined): Partial<Opening> {
  if (opens === undefined) {
    return {};
  }
  return {
    opensAt: opens && 'at' in opens ? new Date(opens.at) : null,
    opensAfterDays: opens && 'afterDays' in opens ? opens.afterDays : null,
  };
}
