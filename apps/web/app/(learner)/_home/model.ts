import type { Access } from '../_courses/access';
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
  /** Lessons added after they finished it, still to do. Left out: none. */
  added?: number;
  /** The home, open on this course. */
  href: string;
  /** By when it has to be done. Left out: there is no date, or it is done. */
  due?: PathDue;
  /** Access may end while a due reminder is on screen. */
  endsAt?: string;
  /** The moment it was completed. Left out while there is something to do in it. */
  completedAt?: string;
  /** Undefined while open, access dates when ended, null when taken offline with no page. */
  closed?: Access | null;
}

/** One card beside the course. Only one of them is `current`: where Continue leads. */
export interface HomeModule {
  id: string;
  title: string;
  state: 'done' | 'current' | 'started' | 'not_started';
  /** How far, 0 to 100. */
  percent: number;
  /** None of its lessons is required. */
  optional?: boolean;
  /** Its next lesson, or its first one once it is done. */
  href: string;
}

/** The course the home is open on. */
export interface HomeCourse {
  id: string;
  title: string;
  /** The address of its picture, the one the admin area shows. */
  cover: string;
  state: CourseState;
  percent: number | null;
  /** Lessons added after they finished it, still to do. Left out: none. */
  added?: number;
  action: 'Start' | 'Continue' | 'Open';
  /** Where the action leads: the next lesson, or the course where it has no lessons to choose. */
  href: string;
  /** Everything in the course by type. */
  upskillHref: string;
  /** A course that was never divided into modules has its lessons as cards. */
  unit: 'Modules' | 'Lessons';
  /** Empty for a course of one item. Null when they could not be read. */
  modules: readonly HomeModule[] | null;
  /** What it is, or how many of its lessons are done. Left out when nobody can say. */
  about?: string;
  /** When its next lesson opens, while everything left to do is still closed. */
  opensAt?: string;
  /** The lesson to go on with. Left out: it is done, holds one thing, or could not be read. */
  next?: Pick<CourseItem, 'title' | 'kind' | 'left' | 'href'>;
}

export interface HomeCourses {
  /**
   * The courses that can open, and the finished ones that closed. The started ones come first. Null
   * when they could not be read.
   */
  courses: readonly CourseCard[] | null;
  /** There are more than these: the page with all courses has them. */
  hasMore: boolean;
  /** Includes past courses even if there are no cards left to show. */
  hasHistory?: boolean;
  /** They had courses and finished every one. */
  hasFinishedAll: boolean;
  /** Null when there is no course to open. */
  active: HomeCourse | null;
  /** The account keeps the course they pick. Left out: this API does not, or nobody can say. */
  keepsChoice?: boolean;
}

/** What all their courses add up to, also those the home does not list. */
export type HomeTotals = Pick<
  CourseTotals,
  'all' | 'inProgress' | 'finished' | 'notStarted' | 'dueSoon' | 'timeSpentSeconds'
>;

export interface LearnerHome extends HomeCourses {
  /** Only for a theme that shows them. Null when they could not be read. */
  totals?: HomeTotals | null;
  /** Null when no coach is linked: the theme then gives its space to the course. */
  coach: Coach | null;
  /** They never had a course, and the company has some they can join. */
  hasOffers?: boolean;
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
