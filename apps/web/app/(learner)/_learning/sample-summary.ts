import {
  SUMMARY_DUE_SOON_DAYS,
  SUMMARY_MONTHS,
  SUMMARY_RECENT,
  type MyLearningSummary,
} from '@open-lms/contracts';
import { SAMPLE_COURSE_LIST, SAMPLE_DUE } from './sample-list';

const MONTH_LENGTH = 7;

const DAY_MS = 86_400_000;

/** How many sample courses are still to do, with their date in the coming days. */
function dueSoonAt(now: Date): number {
  return SAMPLE_COURSE_LIST.items.filter(({ enrolmentId, state }) => {
    const left = Date.parse(SAMPLE_DUE[enrolmentId] ?? '') - now.getTime();
    return state !== 'completed' && left >= 0 && left <= SUMMARY_DUE_SOON_DAYS * DAY_MS;
  }).length;
}

function monthsUntil(now: Date): MyLearningSummary['months'] {
  return Array.from({ length: SUMMARY_MONTHS }, (_unused, index) => {
    const back = SUMMARY_MONTHS - 1 - index;
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back));
    const month = start.toISOString().slice(0, MONTH_LENGTH);
    const completed = SAMPLE_COURSE_LIST.items.filter((item) =>
      item.completedAt?.startsWith(month),
    );
    return { month, completed: completed.length };
  });
}

/** What the sample courses add up to, in the shape the API answers with. */
export function sampleSummary(now: Date): MyLearningSummary {
  const { items } = SAMPLE_COURSE_LIST;
  const countOf = (state: string): number => items.filter((item) => item.state === state).length;
  return {
    asOf: now.toISOString(),
    courses: {
      total: items.length,
      notStarted: countOf('not_started'),
      inProgress: countOf('in_progress'),
      completed: countOf('completed'),
    },
    reopened: 0,
    dueSoon: dueSoonAt(now),
    timeSpentSeconds: 0,
    months: monthsUntil(now),
    recent: items
      .flatMap(({ course, state, attempt, completedAt }) =>
        state === 'not_started' || attempt === null
          ? []
          : [
              {
                courseId: course.id,
                title: course.title,
                state,
                progress: attempt.progress,
                lastActivityAt: completedAt ?? attempt.lastActivityAt,
              },
            ],
      )
      .toSorted((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt))
      .slice(0, SUMMARY_RECENT),
  };
}
