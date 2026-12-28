import 'server-only';
import { cache } from 'react';
import type { ApiResult } from '../../_api/call';
import { listMyCourses } from '../../_api/learning';
import type { MyCourse } from '../../_api/my-course';
import { groupCourses } from '../_courses/path-groups';
import { loadPaths } from '../_learning/paths';
import { loadCourses, loadProfile } from '../_learning/load';
import { skillsOf } from '../_learning/totals';
import { findCourse, homeCourseOf } from './active-course';
import { coachFromSettings, loadCoach } from './coach';
import { courseCards, firstOf, isAllFinished } from './course-cards';
import { earliestDue } from './due-reminders';
import type { CourseCard, HomeCourses, LearnerHome, Skill } from './model';
import { SAMPLE_HOME } from './sample';
import { usesSample } from './uses-sample';

// Far more than anyone has. It only stops a cursor that never ends.
const MOST_PAGES = 50;

interface Read {
  items: MyCourse[];
  nextCursor: string | null;
  /** The course they picked, kept in their account. Undefined: this API does not keep it. */
  kept: string | null | undefined;
}

/**
 * The courses up to the first page that has one to show: a whole page can be finished courses that
 * were taken offline. Null when they could not be read.
 */
async function readCourses(): Promise<Read | null> {
  const items: MyCourse[] = [];
  let cursor: string | undefined;
  let kept: Read['kept'];
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const result = cursor === undefined ? await loadCourses() : await listMyCourses(cursor);
    if (!result.ok) {
      return null;
    }
    const { items: more, nextCursor, activeCourseId } = result.data;
    if (page === 0) {
      kept = activeCourseId;
    }
    items.push(...more);
    if (nextCursor === null || more.some(({ available }) => available)) {
      return { items, nextCursor, kept };
    }
    cursor = nextCursor;
  }
  return null;
}

// One read per request, shared by Home and the independently streamed reminders.
const homeInputs = cache(() => Promise.all([readCourses(), loadPaths()]));

/** Look past the picker without adding hundreds of cards to the browser payload.
 * A failed later page must not take the visible courses off Home. */
export async function loadOlderDue() {
  const [read, paths] = await homeInputs();
  let cursor = read?.nextCursor ?? null;
  const seen = new Set<string>();
  let due: CourseCard[] = [];
  while (cursor !== null && !seen.has(cursor) && seen.size < MOST_PAGES) {
    seen.add(cursor);
    const page = await listMyCourses(cursor);
    if (!page.ok) {
      break;
    }
    const { items, nextCursor } = page.data;
    const cards = courseCards(items, groupCourses(items, paths).groups);
    due = earliestDue([...due, ...cards]);
    cursor = nextCursor;
  }
  return due;
}

interface HomeChoice {
  /** The course in the address, if any. */
  asked?: string;
  /** With nothing started, open on the course due soonest. */
  bySoonest?: boolean;
  /** The course the person was in last, for a theme that opens on it. */
  last?: Promise<string | undefined>;
}

/** The course asked for, else the one they picked before, else the last one, else a started one. */
async function homeCourses({ asked, bySoonest, last }: HomeChoice): Promise<HomeCourses> {
  const [read, paths] = await homeInputs();
  if (read === null) {
    return { courses: null, hasMore: false, hasFinishedAll: false, active: null };
  }
  const { items, nextCursor, kept } = read;
  const hasMore = nextCursor !== null;
  const { groups } = groupCourses(items, paths);
  const wanted = asked ?? kept ?? (await last);
  const found = wanted === undefined ? null : await findCourse(wanted, items);
  const chosen = found ?? firstOf(items, bySoonest, groups);
  return {
    courses: courseCards(items, groups),
    hasHistory: items.length > 0,
    hasMore,
    hasFinishedAll: !hasMore && isAllFinished(items),
    active: chosen === undefined ? null : await homeCourseOf(chosen),
    keepsChoice: kept !== undefined,
  };
}

/** Everything the home needs. */
export async function loadLearnerHome(choice: HomeChoice = {}): Promise<ApiResult<LearnerHome>> {
  if (usesSample()) {
    const coach = coachFromSettings();
    const shown = coach.href === null ? SAMPLE_HOME.coach : coach;
    return { ok: true, data: { ...SAMPLE_HOME, coach: shown, ...(await homeCourses(choice)) } };
  }
  const [coach, profile, courses] = await Promise.all([
    loadCoach(),
    loadProfile(),
    homeCourses(choice),
  ]);
  if (!profile.ok) {
    return profile;
  }
  const skills = skillsOf(profile.data).map(({ id, title, level, target }): Skill => ({
    id,
    title,
    score: null,
    standing: { level, target },
    href: `/skills/${id}`,
  }));
  return { ok: true, data: { coach, skills, ...courses } };
}
