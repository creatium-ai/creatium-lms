import type { SkillPlan } from '@open-lms/contracts';
import type { Access } from '../_courses/access';
import type { OutlineLayout } from '@open-lms/contracts';
import { openFirst } from './open-first';

/** What the learner's other screens show. Themes decide how it looks, never what it holds. */
export interface CourseItem {
  optional?: boolean;
  id: string;
  title: string;
  /** A text of the author that is shown before it. It is no lesson. */
  textAbove?: string;
  /** What it is, in the learner's words: Video, Roleplay, Assessment. */
  kind: string;
  done: boolean;
  /** Begun, and not done yet. */
  started?: boolean;
  /** How far, 0 to 1. Left out: done or not is all there is to say. */
  progress?: number;
  /** How long it still takes, such as "4 min left". Left out: nobody knows, or it is done. */
  left?: string;
  /** Where it opens. */
  href: string;
  /** Set while it is locked: the title of the lesson to finish first. */
  opensAfter?: string;
  /** The ids of the lessons that can open it, set with `opensAfter`. */
  waitsFor?: readonly string[];
  condition?: string;
  /** The moment it waits for. Alone, in a preview: it is open there, and this is when it does. */
  opensAt?: string;
  /** That moment is its own, not that of a lesson before it. */
  ownDay?: boolean;
}

/** Whether it cannot be opened now. What was done stays open to its learner, but not before a day. */
export const isLocked = ({ done, opensAfter, opensAt }: CourseItem): boolean =>
  opensAfter !== undefined && (!done || opensAt !== undefined);

export interface CourseModule {
  id: string;
  title: string;
  /** The module to finish first, or null when this one is open. */
  opensAfter: string | null;
  items: readonly CourseItem[];
  /** A text that is shown after its last lesson. */
  textBelow?: string;
}

export interface Course {
  id: string;
  title: string;
  summary: string | null;
  /** What the learner can do after it, one line each. */
  objectives?: readonly string[];
  /** The address of its picture. Left out: the default one that goes with its title. */
  cover?: string;
  /** `YYYY-MM-DD`, or the moment that day ends. */
  due: string | null;
  /** When the person's access ends. Left out or null: it does not. Once ended nothing opens. */
  access?: Access | null;
  /** That day has passed, and the course is not finished. */
  overdue?: boolean;
  /** The moment it was completed. It stays, also when an item is added later. */
  finishedOn: string | null;
  /** It is taken again for a new certificate, so it is to do. */
  renewing?: true;
  /** Somebody marked it as completed: what is not done was there before, and not added later. */
  marked?: boolean;
  /** How far, 0 to 100, as the server counts it. Left out: the share of items done. */
  percent?: number;
  /** How long all of it takes, such as "1 h 30 min". Left out unless every item has a length. */
  duration?: string | null;
  /** The score that earns the certificate, or null when there is none. */
  certificateAt: number | null;
  /** The names of the person's own groups in the course. Left out for none. */
  groups?: readonly string[];
  /** How its author wants the modules shown. Left out: a list of modules that open and close. */
  outlineLayout?: OutlineLayout;
  modules: readonly CourseModule[];
}

export interface Practice {
  id: string;
  title: string;
  date: string;
  /** Out of 100. */
  score: number;
}

/** Scored practice in one skill. */
export interface PracticeScores {
  sessions: number;
  average: number;
  /** Change since the first session, or null until there are two. */
  improvement: number | null;
  /** The latest sessions, oldest first. Never empty. */
  recent: readonly Practice[];
}

/** Where the person stands on a skill, from 1 to `TOP_LEVEL`. */
export interface Standing {
  /** Null until the skill was measured. */
  level: number | null;
  /** What their job role asks for, or null when it asks for nothing. */
  target: number | null;
}

/** The top of the scale in `SkillLevel` of the contracts. */
export const TOP_LEVEL = 5;

export interface SkillProgress extends Standing {
  id: string;
  title: string;
  /** Null while there are no scores for the skill. The API has none yet. */
  practice: PracticeScores | null;
}

export interface MonthFinished {
  /** `YYYY-MM`. */
  id: string;
  label: string;
  finished: number;
}

export interface RecentCourse {
  id: string;
  title: string;
  /** When the person was last in it. */
  at: string;
  /** How far, 0 to 100, or null once it is completed. */
  percent: number | null;
  /** Lessons added since they completed it. */
  added?: number;
}

/** What the person's own courses add up to. */
export interface CourseTotals {
  /** Every course they have, one that closed unfinished too. No sum of the others gives it. */
  all: number;
  finished: number;
  inProgress: number;
  notStarted: number;
  /** Still to complete, and due in the coming days. */
  dueSoon: number;
  timeSpentSeconds: number;
  /** The latest months, oldest first, each with the courses finished in it. */
  months: readonly MonthFinished[];
  lastUnfinishedCourseId?: string;
  /** Newest first. */
  recent: readonly RecentCourse[];
}

export interface Learning {
  courses: CourseTotals;
  skills: readonly SkillProgress[];
}

export interface Connector {
  id: string;
  name: string;
  /** What is read from it. */
  text: string;
  /** Null when the project has no picture for it. */
  logo: string | null;
  /** There is something to disconnect, also while it needs attention. */
  connected: boolean;
  /** How it is doing, in a word or two; null while it is not connected, which its button says. */
  state: string | null;
  /** What the person should know or do; null when there is nothing to add. */
  detail: string | null;
  /** The person has to sign in again before anything new is read. */
  reconnect: boolean;
  /** The first read is running, so the state changes by itself. */
  reading: boolean;
  /** Whether coaches may use what is read; null when there is nothing to decide. */
  coachesMayUse: boolean | null;
}

export interface UpskillItem {
  id: string;
  title: string;
  text: string | null;
  href: string;
  /** What its button says. Left out: Start. */
  action?: 'Continue' | 'Open';
}

/** What helps with one skill, or what one course holds, by kind. The home opens it from "Upskill". */
export interface Upskill {
  id: string;
  title: string;
  /** Left out for a course: only a skill has a level. */
  standing?: Standing;
  /** The plan for a skill, or null when there is none yet. Left out where there cannot be one. */
  plan?: SkillPlan | null;
  courses: readonly UpskillItem[];
  /** The courses could not be read, so nobody knows whether there are any. */
  coursesFailed?: true;
  coaches: readonly UpskillItem[];
  roleplays: readonly UpskillItem[];
  assessments: readonly UpskillItem[];
}

/** What a kind without items says. */
export const noneText = (
  { coursesFailed }: Pick<Upskill, 'coursesFailed'>,
  { key, empty }: { key: string; empty: string },
): string =>
  coursesFailed && key === 'courses'
    ? 'Your courses for this skill could not be loaded. Reload to try again.'
    : empty;

export interface CourseProgress {
  done: number;
  total: number;
  percent: number;
}

export function progressOf({
  modules,
  percent: counted,
}: Pick<Course, 'modules' | 'percent'>): CourseProgress {
  const items = modules.flatMap((module) => module.items).filter((item) => !item.optional);
  const done = items.filter((item) => item.done).length;
  const share = items.length === 0 ? 0 : Math.round((done / items.length) * 100);
  return { done, total: items.length, percent: counted ?? share };
}

/**
 * The item to carry on with, else the first one still to do, in a module that is open. An optional
 * one only when a required one waits for it.
 */
export function nextItemOf({
  modules,
  access,
}: Pick<Course, 'modules' | 'access'>): CourseItem | undefined {
  if (access?.ended) {
    return undefined;
  }
  const items = modules
    .filter((module) => module.opensAfter === null)
    .flatMap((module) => module.items);
  const steps = items.map((item) => {
    const { id, optional, started, done, opensAfter } = item;
    const waitsFor = opensAfter === undefined ? undefined : (item.waitsFor ?? []);
    return { id, optional, started, done, waitsFor, item };
  });
  return openFirst(steps)?.item;
}

/** When the first of what is left to do opens, while none of it can be opened yet. */
export function nextOpening(course: Pick<Course, 'modules' | 'access'>): string | undefined {
  if (course.access?.ended || nextItemOf(course)) {
    return undefined;
  }
  const left = course.modules.flatMap(({ items }) => items).filter((item) => !item.done);
  const required = left.filter((item) => !item.optional);
  const times = (required.length > 0 ? required : left).flatMap(({ opensAt }) => opensAt ?? []);
  return times.sort((one, other) => Date.parse(one) - Date.parse(other))[0];
}

/** Any lesson was opened, also an optional one, which does not count for how far the course is. */
export const isBegun = ({ modules }: Pick<Course, 'modules'>): boolean =>
  modules.some(({ items }) => items.some(({ started, done }) => started || done));

const longDate = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const shortDate = new Intl.DateTimeFormat('en-US', {
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

export const longDay = (date: string): string => longDate.format(new Date(date));
export const shortDay = (date: string): string => shortDate.format(new Date(date));
