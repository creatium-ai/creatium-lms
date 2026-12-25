import 'server-only';
import type { ApiResult } from '../../_api/call';
import { listMyCourses } from '../../_api/learning';
import type { MyCourse } from '../../_api/my-course';
import { loadCourses, loadProfile, loadTotals } from '../_learning/load';
import { skillsOf } from '../_learning/totals';
import { findCourse, homeCourseOf } from './active-course';
import { coachFromSettings, loadCoach } from './coach';
import { courseCards, firstOf, isAllFinished } from './course-cards';
import type { HomeCourses, LearnerHome, Skill } from './model';
import { SAMPLE_HOME } from './sample';
import { usesSample } from './uses-sample';

// Far more than anyone has. It only stops a cursor that never ends.
const MOST_PAGES = 50;

interface Read {
  items: MyCourse[];
  hasMore: boolean;
}

/**
 * The courses up to the first page that has one to show: a whole page can be finished courses that
 * were taken offline. Null when they could not be read.
 */
async function readCourses(): Promise<Read | null> {
  const items: MyCourse[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MOST_PAGES; page += 1) {
    const result = cursor === undefined ? await loadCourses() : await listMyCourses(cursor);
    if (!result.ok) {
      return null;
    }
    const { items: more, nextCursor } = result.data;
    items.push(...more);
    if (nextCursor === null || more.some(({ available }) => available)) {
      return { items, hasMore: nextCursor !== null };
    }
    cursor = nextCursor;
  }
  return null;
}

/** The course that was asked for, else one that was started. */
async function homeCourses(asked: string | undefined): Promise<HomeCourses> {
  const read = await readCourses();
  if (read === null) {
    return { courses: null, hasMore: false, hasFinishedAll: false, active: null };
  }
  const { items, hasMore } = read;
  const found = asked === undefined ? null : await findCourse(asked, items);
  const active = found ?? firstOf(items);
  return {
    courses: courseCards(items),
    hasMore,
    hasFinishedAll: !hasMore && isAllFinished(items),
    active: active === undefined ? null : await homeCourseOf(active),
  };
}

/** Everything the home needs. `asked` is the course in the address, if any. */
export async function loadLearnerHome(asked?: string): Promise<ApiResult<LearnerHome>> {
  if (usesSample()) {
    const coach = coachFromSettings();
    const shown = coach.href === null ? SAMPLE_HOME.coach : coach;
    const courses = await homeCourses(asked);
    const totals = await loadTotals();
    return {
      ok: true,
      data: { ...SAMPLE_HOME, coach: shown, ...courses, totals: totals.ok ? totals.data : null },
    };
  }
  const [coach, profile, courses, totals] = await Promise.all([
    loadCoach(),
    loadProfile(),
    homeCourses(asked),
    loadTotals(),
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
  return { ok: true, data: { coach, skills, ...courses, totals: totals.ok ? totals.data : null } };
}
