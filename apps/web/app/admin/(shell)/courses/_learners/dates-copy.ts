import type { DatesResult } from '../_actions/dates';
import { readableDate } from '../_course/model';
import { DUE_COPY, dueFailed } from '../_due/due-copy';

export const DATES_COPY = {
  ends: 'Access ends',
  ended: 'Access ended',
  endsHint: 'They can open lessons until the end of this day.',
  lastDay: 'Last day of access',
  changeDates: 'Change dates',
  changeEnd: 'Change when access ends',
  endWrong: DUE_COPY.dateWrong,
  beforeDue: 'Access cannot end before their due date.',
  afterEnd: 'This is after the day access ends. Move Access ends first.',
  moved:
    'Someone else changed when access ends while this was open. Close this, then open it again to see the new day.',
  dueElsewhere: 'Their due date comes from a group, team or learning path.',
} as const;

export const datesTitle = (name: string): string => `Dates for ${name}`;
export const accessTitle = (name: string): string => `Access for ${name}`;
export const datesSaved = (name: string): string => `The dates for ${name} are saved.`;

/** "Access ends 14 Jan 2027", in UTC as due days are. */
export const endWords = (at: string, ended: boolean): string =>
  `${ended ? DATES_COPY.ended : DATES_COPY.ends} ${readableDate(at)}`;

const REFUSED = {
  after_end: DATES_COPY.afterEnd,
  before_due: DATES_COPY.beforeDue,
  end_past: DATES_COPY.endWrong,
  moved: DATES_COPY.moved,
} as const;

type Failed = Exclude<DatesResult, { kind: 'done' }>;
type OfDates = Extract<Failed, { kind: keyof typeof REFUSED }>;

const isOfDates = (result: Failed): result is OfDates => result.kind in REFUSED;

export const datesFailed = (result: Failed): string =>
  isOfDates(result) ? REFUSED[result.kind] : dueFailed(result);
