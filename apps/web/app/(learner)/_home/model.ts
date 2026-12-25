import type { PathDue } from '../_courses/path-groups';
import type { CourseItem, CourseTotals, Standing } from '../_learning/model';

/** What the learner's home shows. Themes decide how it looks, never what it holds. */
export interface Skill {
  id: string;
  title: string;
  /** Latest score out of 100, or null before the first practice. */
  score: number | null;
  /** Their level and target in the profile, shown until there is a score. */
  standing?: Standing;
  href: string;
}

export interface Coach {
  name: string;
  /** Null when the coach has no picture: the theme draws something in its place. */
  image: string | null;
  /** What opens it. Null until one is connected: it shows, and says so. */
  href: string | null;
}

type CourseState = 'not_started' | 'in_progress' | 'completed';

/** One of the person's courses, to change to. */
export interface CourseCard {
  id: string;
  title: string;
  /** The address of its picture, the one the admin area shows. */
  cover: string;
  state: CourseState;
  /** How far, 0 to 100, or null before the start. */
  percent: number | null;
  /** The home, open on this course. */
  href: string;
  /** By when it has to be done. Left out: there is no date, or it is done. */
  due?: PathDue;
  /** The moment it was completed. Left out while it is not. */
  completedAt?: string;
}

/** The course the home is open on. */
export interface HomeCourse {
  id: string;
  title: string;
  /** The address of its picture, the one the admin area shows. */
  cover: string;
  state: CourseState;
  percent: number | null;
  action: 'Start' | 'Continue' | 'Open';
  /** Where the action leads: the next lesson, or the course where it has no lessons to choose. */
  href: string;
  /** What it is, or how many of its lessons are done. Null when nobody can say. */
  about: string | null;
  /** The lesson to go on with. Null when it is done, holds one thing, or could not be read. */
  next: Pick<CourseItem, 'title' | 'kind' | 'left' | 'href'> | null;
}

export interface HomeCourses {
  /** The courses that can open, the started ones first. Null when they could not be read. */
  courses: readonly CourseCard[] | null;
  /** There are more than these: the page with all courses has them. */
  hasMore: boolean;
  /** They had courses and finished every one. */
  hasFinishedAll: boolean;
  /** Null when there is no course to open. */
  active: HomeCourse | null;
}

/** What all their courses add up to, also those the home does not list. */
export type HomeTotals = Pick<
  CourseTotals,
  'inProgress' | 'finished' | 'notStarted' | 'dueSoon' | 'timeSpentSeconds'
>;

export interface LearnerHome extends HomeCourses {
  /** Null when they could not be read. */
  totals: HomeTotals | null;
  /** Null when no coach is linked: the theme then gives its space to the course. */
  coach: Coach | null;
  /** The skills of their profile. Empty for most people. */
  skills: readonly Skill[];
}

export type SkillLevel = 'not_started' | 'needs_work' | 'on_track';

const ON_TRACK_FROM = 50;

/** Null when there is a level but no target to hold it against. */
export function levelOf({ score, standing }: Pick<Skill, 'score' | 'standing'>): SkillLevel | null {
  if (score !== null) {
    return score >= ON_TRACK_FROM ? 'on_track' : 'needs_work';
  }
  const { level, target } = standing ?? { level: null, target: null };
  if (level === null) {
    return 'not_started';
  }
  if (target === null) {
    return null;
  }
  return level >= target ? 'on_track' : 'needs_work';
}

export const LEVEL_LABELS: Readonly<Record<SkillLevel, string>> = {
  not_started: 'Not started',
  needs_work: 'Needs work',
  on_track: 'On track',
};
