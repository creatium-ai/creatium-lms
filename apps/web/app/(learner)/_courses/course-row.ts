import { ACTIVITY_LABEL, type LinkShown } from '../../_api/link-activity';
import type { MyCourse, MyCourseKind } from '../../_api/my-course';
import { percentSoFar } from '../../admin/_ui/percent';
import { coverOf } from './cover';
import { coursePath } from '../_ui/routes';

export type CourseState = MyCourse['state'];

export interface CourseRow {
  key: string;
  courseId: string;
  title: string;
  /** The address of its picture, the one the admin area shows. */
  cover: string;
  /** Null once the course is taken offline: it is listed because it was completed. */
  href: string | null;
  /** What it is, or how many lessons it has. Null for a course completed before it had content. */
  kind: string | null;
  duration: string | null;
  state: CourseState;
  /** How far, 0 to 100, while in progress. */
  percent: number | null;
  completedAt: string | null;
  /** The moment it has to be done by, or null. */
  dueAt: string | null;
}

export const KIND_LABEL: Readonly<Record<MyCourseKind, string>> = {
  link: 'Web page',
  page: 'Page',
  video: 'Video',
  coach: 'Coach',
  roleplay: 'Roleplay',
  lti: 'Outside tool',
  scorm: 'Interactive course',
  cmi5: 'Interactive course',
  // A type newer than this page: it says no more than it knows.
  other: 'Course',
};

/** The same, for one item of a course made of several. */
export const ITEM_KIND_LABEL: Readonly<Record<MyCourseKind, string>> = {
  ...KIND_LABEL,
  scorm: 'Interactive lesson',
  cmi5: 'Interactive lesson',
  other: 'Item',
};

/** What an item is called. A link that is more than a page says what it is. */
export const itemLabel = ({ kind, activity }: { kind: MyCourseKind } & LinkShown): string =>
  activity ? ACTIVITY_LABEL[activity] : ITEM_KIND_LABEL[kind];

const MINUTE = 60;
const FULL = 100;

/** A length as "20 s", "12 min" or "1 h 30 min"; null when the author typed none. */
export function durationText(seconds: number | null): string | null {
  if (seconds === null || seconds <= 0) {
    return null;
  }
  if (seconds < MINUTE) {
    return `${seconds} s`;
  }
  const minutes = Math.round(seconds / MINUTE);
  const hours = Math.floor(minutes / MINUTE);
  const rest = minutes % MINUTE;
  const parts = [hours > 0 ? `${hours} h` : null, rest > 0 ? `${rest} min` : null];
  return parts.filter(Boolean).join(' ');
}

/** A place in a video, or its length, as a player shows it: "3:20" or "1:05:09". */
export function clockText(seconds: number): string {
  const whole = Math.floor(seconds);
  const hours = Math.floor(whole / (MINUTE * MINUTE));
  const minutes = Math.floor(whole / MINUTE) % MINUTE;
  const two = (part: number): string => String(part).padStart(2, '0');
  const rest = two(whole % MINUTE);
  return hours > 0 ? `${hours}:${two(minutes)}:${rest}` : `${minutes}:${rest}`;
}

/** How far, from 0 to 1, as a whole percent rounded down. Only 1, which is done, reads 100. */
export const percentOf = (share: number): number =>
  share >= 1 ? FULL : Math.max(0, percentSoFar(share));

function kindOf({ course, itemCounts, state }: MyCourse): string | null {
  if (itemCounts !== undefined) {
    const { completed, total } = itemCounts;
    const lessons = total === 1 ? '1 lesson' : `${total} lessons`;
    return state === 'in_progress' ? `${completed} of ${lessons}` : lessons;
  }
  return course.kind === null ? null : KIND_LABEL[course.kind];
}

// The state is the server's word; the page only adds how far, or when.
function stateOf(item: MyCourse): Pick<CourseRow, 'state' | 'percent' | 'completedAt'> {
  const { state } = item;
  const started = state === 'in_progress';
  return {
    state,
    percent: started ? percentSoFar(item.attempt?.progress ?? 0) : null,
    completedAt: started ? null : (item.completedAt ?? item.attempt?.completedAt ?? null),
  };
}

/** One enrolment as a row of "My courses". Every figure is the server's. */
export function toCourseRow(item: MyCourse): CourseRow {
  return {
    key: item.enrolmentId,
    courseId: item.course.id,
    title: item.course.title,
    cover: coverOf(item.course),
    href: item.available ? coursePath(item.course.id) : null,
    kind: kindOf(item),
    duration: durationText(item.course.durationSeconds),
    dueAt: item.dueAt,
    ...stateOf(item),
  };
}
