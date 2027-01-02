import type { LearningSummary, ReportCourse, UnitProgress } from '@open-lms/contracts';
import { percentDone } from '../../../_ui/percent';
import type { PeriodDays } from './address';
import { teamLabels } from './team-labels';

/** Below this share the bar is lighter, as the note beside the bars says. */
export const LOW_PERCENT = 60;
const NO_ONE_ENROLLED = 'No one enrolled';

const COUNT = new Intl.NumberFormat('en-US');
export const countText = (count: number): string => COUNT.format(count);

/** A share in whole percent, as Home and the cards of the courses say it. Null of nothing. */
export const percentOf = (part: number, all: number): number | null =>
  all === 0 ? null : percentDone(part, all);

export const UNKNOWN = '\u2014';
export const percentText = (percent: number | null): string =>
  percent === null ? UNKNOWN : `${percent}%`;

export interface Figure {
  label: string;
  value: string;
  note: string | null;
  /** The full comparison in place of the short note for a screen reader. */
  spoken?: string;
  more?: boolean;
}

/** Compare counts, including changes too small to show as a whole percent. */
export function changeText(
  now: number,
  before: number,
  days: PeriodDays,
): Pick<Figure, 'note' | 'spoken' | 'more'> {
  const period = `in the ${days} days before`;
  if (before === 0) {
    return { note: null, spoken: `None ${period}` };
  }
  if (now === before) {
    return { note: 'Same', spoken: `Same as ${period}` };
  }
  const more = now > before;
  const note = `${countText(Math.abs(now - before))} ${more ? 'more' : 'fewer'}`;
  return { note, spoken: `${note} than ${period}`, more };
}

/** What the completion rate leaves out, on the page and in the file. */
export const NOT_CURRENT = 'removed enrollments, deactivated people and unpublished courses';

type Counts = Pick<LearningSummary, 'figures' | 'previous'>;

// The API counts active people over 7 and over 30 days only, so 90 days shows the 30, and says so.
function activeLearners({ figures }: Counts, days: PeriodDays): Figure {
  const week = days === '7';
  const { last7Days, last30Days } = figures.activeLearners;
  return {
    label: 'Active learners',
    value: countText(week ? last7Days : last30Days),
    note: days === '90' ? 'in 30 days' : null,
  };
}

/** The figures of the page, in order. The completion rate is as things stand now. */
export function figuresOf(counts: Counts, days: PeriodDays): Figure[] {
  const { figures, previous } = counts;
  const { completed, enrolments } = figures.completion;
  return [
    {
      label: 'Completion rate',
      value: percentText(percentOf(completed, enrolments)),
      note:
        enrolments === 0 ? NO_ONE_ENROLLED : `${countText(completed)} of ${countText(enrolments)}`,
    },
    activeLearners(counts, days),
    {
      label: 'Completed',
      value: countText(figures.completed),
      ...changeText(figures.completed, previous.completed, days),
    },
    {
      label: 'Enrolled',
      value: countText(figures.enrolled),
      ...changeText(figures.enrolled, previous.enrolled, days),
    },
  ];
}

export interface ProgressBar {
  id: string;
  title: string;
  percent: number | null;
  low: boolean;
  caption: string;
}

const shareOf = (completed: number, all: number): Pick<ProgressBar, 'percent' | 'low'> => {
  const percent = percentOf(completed, all);
  return { percent, low: percent !== null && percent < LOW_PERCENT };
};

/** A bar has no path, so the name alone must distinguish it from the other links. */
export function teamBars(teams: UnitProgress[]): ProgressBar[] {
  const label = teamLabels(teams);
  return teams.map((team) => teamBarOf({ ...team, name: label(team) }));
}

/** One team's bar: how many of the courses its people are enrolled in now are finished. */
export const teamBarOf = ({ id, name, enrolments, completed }: UnitProgress): ProgressBar => ({
  id,
  title: name,
  ...shareOf(completed, enrolments),
  caption:
    enrolments === 0
      ? NO_ONE_ENROLLED
      : `${countText(completed)} of ${countText(enrolments)} enrollments finished`,
});

/** One course's bar: how many of the people enrolled in it now have finished it. */
export function barOf({ id, title, published, learners, completed }: ReportCourse): ProgressBar {
  const people =
    learners === 0 ? NO_ONE_ENROLLED : `${countText(completed)} of ${countText(learners)} finished`;
  return {
    id,
    title,
    ...shareOf(completed, learners),
    caption: published ? people : `Draft, ${people.toLowerCase()}`,
  };
}
