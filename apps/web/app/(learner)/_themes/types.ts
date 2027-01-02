import type {
  AppLanguage,
  BrandLook,
  CalendarLink,
  CoachMemory,
  LearnerThemeId,
  MyCompanyPolicy,
  MyLanguage,
  NoticeChoices,
  PriorLearning,
} from '@open-lms/contracts';
import type { LmsRow } from '../../_lms/row';
import type { ComponentType, ReactNode } from 'react';
import type { MyCourse, MyCourseList } from '../../_api/my-course';
import type { OwnBadges } from '../../_badges/my-badges';
import type { Brand, Ground } from '../_home/brand';
import type { Coach, LearnerHome } from '../_home/model';
import type { Connector, Course, Learning, Upskill } from '../_learning/model';
import type { LearnerPath } from '../_learning/paths';
import type { Enroll, OfferList } from '../_courses/offers';

export type Section = 'home' | 'courses' | 'progress' | 'community' | 'settings';

export interface LearnerPerson {
  name: string;
  /** True when some part of the admin area is open to this person, or waits for a one-time code. */
  hasAdminAccess: boolean;
  /** May open Courses and choose people to enroll. */
  canAssignCourses?: true;
  /** Set when their account has, or may make, more than this one LMS. */
  manyLms?: true;
  /** Community is on, so the menu leads to it. */
  hasCommunity?: true;
}

/** What the account menu shows of the person beside their name. */
export interface LearnerAccount {
  email: string;
  /** False when a directory gives the name, or nobody could say. */
  canChangeName: boolean;
}

export interface ShellProps {
  /** Null while nobody is signed in: the theme then draws no menu, only its frame. */
  person: LearnerPerson | null;
  account?: LearnerAccount | null;
  brand: Brand;
  /** The organisation's own colors: see `learnerStyle`. Null leaves the theme's. */
  look: BrandLook | null;
  /** The organisation's own background picture; null leaves the theme's. */
  background: string | null;
  /** Where sign-out lives; null leaves "Sign out" off the menu. */
  signOutPath: string | null;
  /** The coach to reach from every page, or null when none is set. */
  coach?: Coach | null;
  /** The code that opens this LMS on a phone, for the bar of the home. */
  phone?: ReactNode;
  children: ReactNode;
}

export interface NoticeProps {
  title: string;
  text: string;
}

export interface CoursesProps {
  /** The first page of the list. A theme asks for more with `useCoursePages`. */
  first: MyCourseList;
  /** Due dates by enrolment id, `YYYY-MM-DD`. Sample data only: the API's courses carry theirs. */
  due?: Readonly<Record<string, string>>;
  /** Learning paths, most urgent first. Null when they could not be read. */
  paths?: readonly LearnerPath[] | null;
  /** The next course of the most urgent path, when `first` does not hold it. */
  next?: MyCourse | null;
  /** The id of the course the address asks to have as the active one. */
  asked?: string | null;
  /** That course, when `first` does not hold it. */
  askedCourse?: MyCourse | null;
  /** The first page of the courses the person can enroll in on their own. */
  offers?: OfferList;
  enroll?: Enroll;
}

/** The shapes a page can have while it loads. Pages with the same layout share one. */
export const LOADING_SCREENS = [
  'home',
  'courses',
  'course',
  'item',
  'upskill',
  'analytics',
  'settings',
  'notifications',
  'notice',
] as const;
export type LoadingScreen = (typeof LOADING_SCREENS)[number];

export interface LoadingProps {
  screen: LoadingScreen;
  /** The coach comes from the settings, so the home knows before it loads whether there is one. */
  hasCoach?: boolean;
}

/** What the person and their company chose, and what there is to choose from. */
export interface LanguageSetting extends MyLanguage {
  offered: readonly AppLanguage[];
}

export interface SettingsProps {
  /** Left out where the install has one language. */
  language?: LanguageSetting;
  desktopApp?: boolean;
  connectors: readonly Connector[];
  /** The name of the account the person just came back from connecting. */
  justConnected?: string;
  /** What coaches remember of the person. Left out where there is nothing to switch. */
  coachMemory?: CoachMemory;
  /** When Google last became a way into their account. */
  google?: string;
  /** Their account's LMSs, once there are two or more. */
  lms?: readonly LmsRow[];
  /** Left out with an API that has no calendar links yet, and `failed` when it could not be read. */
  calendar?: CalendarLink | 'failed';
  /** The badges they were given, once they have one. */
  badges?: OwnBadges;
  /** The company's published policies, once it has one. */
  policies?: readonly MyCompanyPolicy[];
  /** What the person learned elsewhere. Left out with an API that does not know of it yet. */
  priorLearning?: readonly PriorLearning[] | 'failed';
  /** The emails and alerts they get, and which of them they turned off. */
  notices?: NoticeChoices['items'];
}

/**
 * One look for the whole learner app. A theme brings its own components, so it can place
 * things differently, not only color them. Pages load the data and hand it over.
 */
export interface LearnerTheme {
  id: LearnerThemeId;
  name: string;
  /**
   * The address of the picture behind every screen until an admin sets another, to load it early.
   * Null where there is none.
   */
  picture: string | null;
  /** Which logo reads on its header. */
  ground: Ground;
  /** Its home shows what all their courses add up to. Left out: the page does not ask for it. */
  showsTotals?: true;
  /** With nothing started, the home opens on the course due soonest: its cards start there too. */
  opensOnSoonest?: true;
  /**
   * The frame around every screen: background, menu and account. It also colors the parts the
   * course player and the messages are built from, which every theme shares. A frame that keeps
   * something fixed at the bottom sets `--covered-bottom` to its height, for the players to fit.
   */
  Shell: ComponentType<ShellProps>;
  /** What a shared screen sits on, such as the course player. */
  Panel: ComponentType<{ children: ReactNode }>;
  Home: ComponentType<{ home: LearnerHome }>;
  /** Opens from "Upskill" on the home. */
  Upskill: ComponentType<{ upskill: Upskill }>;
  Courses: ComponentType<CoursesProps>;
  /** A course made of modules. Each item opens on a page of its own, with the shared player. */
  Course: ComponentType<{ course: Course }>;
  /** `skill` is the one to open first. Without it, all the person's courses together. */
  Analytics: ComponentType<{ learning: Learning; skill?: string }>;
  Settings: ComponentType<SettingsProps>;
  /** A short message in place of a screen, such as one that is not built yet. */
  Notice: ComponentType<NoticeProps>;
  /** The shape of a screen until it comes, at the same places. Nothing in it takes the focus. */
  Loading: ComponentType<LoadingProps>;
}
