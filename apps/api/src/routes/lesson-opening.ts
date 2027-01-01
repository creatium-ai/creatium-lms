import type { LessonOpening, OpeningCondition } from '@open-lms/contracts';
import type { Opening } from '@open-lms/db';

type When = NonNullable<LessonOpening['when']>;

/** In one order of its parts, and its ids as the database writes them. */
const conditionOf = (condition: OpeningCondition): OpeningCondition =>
  'lesson' in condition
    ? {
        lesson: condition.lesson.toLowerCase(),
        ...(condition.percent !== undefined && { percent: condition.percent }),
      }
    : { module: condition.module.toLowerCase() };

const whenOf = ({ match, conditions }: When): When => ({
  match,
  conditions: conditions.map(conditionOf),
});

/** When a lesson or a module opens, as an author reads it. Nothing when it always is. */
export function shownOpening({ opensAt, opensAfterDays, opensWhen }: Partial<Opening>): {
  opens?: LessonOpening;
} {
  const when = opensWhen ? { when: whenOf(opensWhen) } : undefined;
  if (opensAt) {
    return { opens: { at: opensAt.toISOString(), ...when } };
  }
  if (typeof opensAfterDays === 'number') {
    return { opens: { afterDays: opensAfterDays, ...when } };
  }
  return when ? { opens: when } : {};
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
    opensWhen: opens?.when ? whenOf(opens.when) : null,
  };
}
