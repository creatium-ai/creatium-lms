import { soonestDueAt } from '@open-lms/contracts';
import { ACTIVITY_LABEL, type LinkShown } from '../../_api/link-activity';
import type { MyCourse, MyCourseKind } from '../../_api/my-course';
import { percentOfAll, percentSoFar } from '../../admin/_ui/percent';
import { accessOf, type Access } from './access';
import { coverOf } from './cover';
import { coursePath } from '../_ui/routes';
import { completedOn } from './completed-on';

export type CourseState = MyCourse['state'];

export interface CourseRow {
  key: string;
  courseId: string;
  title: string;
  /** The address of its picture, the one the admin area shows. */
  cover: string;
  /**
   * Null once the course is taken offline: it is listed because it was completed. One whose access
   * ended keeps its page, which says so and opens nothing.
   */
  href: string | null;
  access: Access | null;
  /** What it is, or how many lessons it has. Null for a course completed before it had content. */
  kind: string | null;
  duration: string | null;
  state: CourseState;
  /** The access ended before it was completed: no state's filter shows it, as no figure counts it. */
  isOver?: true;
  /** How far, 0 to 100, while in progress. */
  percent: number | null;
  /** Kept from the first time every lesson was done, also when one is added later. */
  completedAt: string | null;
  /** Required lessons still to do after the person completed the course. */
  added: number;
  /** The moment it has to be done by, or null. */
  dueAt: string | null;
}

export const KIND_LABEL: Readonly<Record<MyCourseKind, string>> = {
  link: 'Web page',
  page: 'Page',
  file: 'File',
  session: 'Classroom session',
  questions: 'Questions',
  collection: 'Collection',
  poll: 'Poll',
  assignment: 'Assignment',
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

type Labeled = { kind: MyCourseKind } & LinkShown & Pick<MyCourse['course'], 'addon'>;

/**
 * What an item is called. A link that is more than a page says what it is, and a lesson of an add-on
 * is called by that.
 */
export const itemLabel = ({ kind, activity, addon }: Labeled): string =>
  activity ? ACTIVITY_LABEL[activity] : (addon?.name ?? ITEM_KIND_LABEL[kind]);

const IN_PROGRESS = 'in_progress';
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

/**
 * What a finished course has that its learner has not done: the API keeps such a course completed.
 * One that was marked as completed by hand has nothing new.
 */
const addedTo = ({ state, available, completedByHand, itemCounts }: MyCourse): number =>
  state === 'completed' && available && !completedByHand && itemCounts
    ? itemCounts.total - itemCounts.completed
    : 0;

export const addedText = (added: number): string =>
  added === 1 ? '1 required lesson left' : `${added} required lessons left`;

function kindOf({ course, itemCounts }: MyCourse, state: CourseState): string | null {
  if (itemCounts !== undefined) {
    const { completed, total, optional } = itemCounts;
    const lesson = optional ? 'required lesson' : 'lesson';
    const lessons = total === 1 ? `1 ${lesson}` : `${total} ${lesson}s`;
    return state === IN_PROGRESS ? `${completed} of ${lessons}` : lessons;
  }
  return course.kind === null ? null : KIND_LABEL[course.kind];
}

type Standing = Pick<CourseRow, 'state' | 'percent' | 'completedAt' | 'added'>;

// The state is the server's word; the page only adds how far, or when. The one exception is a
// finished course with required lessons left.
function stateOf(item: MyCourse): Standing {
  const { state, itemCounts } = item;
  const started = state === IN_PROGRESS;
  const completedAt = started ? null : (completedOn(item) ?? item.attempt?.completedAt ?? null);
  const added = addedTo(item);
  if (itemCounts && added > 0) {
    const percent = percentOfAll(itemCounts.completed, itemCounts.total);
    return { state: IN_PROGRESS, percent, completedAt, added };
  }
  const percent = started ? percentSoFar(item.attempt?.progress ?? 0) : null;
  return { state, percent, completedAt, added: 0 };
}

/** One enrolment as a row of "My courses". Every figure is the server's. */
export function toCourseRow(item: MyCourse): CourseRow {
  const standing = stateOf(item);
  return {
    key: item.enrolmentId,
    courseId: item.course.id,
    title: item.course.title,
    cover: coverOf(item.course),
    href: item.available || item.ended ? coursePath(item.course.id) : null,
    access: accessOf(item),
    kind: kindOf(item, standing.state),
    duration: durationText(item.course.durationSeconds),
    dueAt: item.ended || item.renewing ? null : soonestDueAt(item),
    ...standing,
    ...(item.countedAs === 'ended' ? { isOver: true } : {}),
  };
}
