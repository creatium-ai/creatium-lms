import 'server-only';
import { cache } from 'react';
import type { CalendarLink, CoachMemory, NoticeChoices } from '@open-lms/contracts';
import type { MyCourseList } from '../../_api/my-course';
import type { ApiResult } from '../../_api/call';
import { readCalendarLink } from '../../_api/calendar-link';
import { readCoachMemory } from '../../_api/coach-memory';
import { listMyConnections } from '../../_api/connections';
import { listMyCourses, readMyProfile, readMySummary } from '../../_api/learning';
import { readMySkillCourses } from '../../_api/my-skill-courses';
import { readNoticeChoices } from '../../_api/notice-choices';
import { readMySkillPlan } from '../../_api/skill-plans';
import { connectorOf } from '../_connections/connection-copy';
import { usesSample } from '../_home/uses-sample';
import type { Connector, Course, CourseTotals, Learning, Upskill } from './model';
import { SAMPLE_CONNECTORS, SAMPLE_SKILLS, SAMPLE_UPSKILL } from './sample';
import { SAMPLE_COURSES } from './sample-courses';
import { SAMPLE_COURSE_LIST, SAMPLE_DUE } from './sample-list';
import { sampleSummary } from './sample-summary';
import { skillsOf, totalsOf, upskillOf } from './totals';

/** The first page of the person's courses. */
export const loadCourses = async (includePathDates = false): Promise<ApiResult<MyCourseList>> => {
  if (usesSample()) {
    return { ok: true, data: SAMPLE_COURSE_LIST };
  }
  return includePathDates ? listMyCourses(undefined, undefined, true) : listMyCourses(undefined);
};

/** The sample courses' due dates. The API's courses carry their own. */
export const loadDueDates = (): Readonly<Record<string, string>> | undefined =>
  usesSample() ? SAMPLE_DUE : undefined;

/** A sample course with its modules. The API's courses have none yet, and play on their own page. */
export const sampleCourse = (id: string): Course | undefined =>
  SAMPLE_COURSES.find((course) => course.id === id);

// The page and its browser-tab title both need the profile; one request asks the API once.
export const loadProfile = cache(() => readMyProfile());
const loadSkillCourses = cache(readMySkillCourses);
const loadSkillPlan = cache(readMySkillPlan);

// An id of no skill has no courses either, and the profile says there is no such skill. An API that
// is not updated yet has no such address.
const isMissing = (result: ApiResult<unknown>): boolean =>
  !result.ok && result.failure.code === 'not_found';

/** One skill of the person's profile. `undefined` says there is no such skill in it. */
export async function loadUpskill(skillId: string): Promise<ApiResult<Upskill | undefined>> {
  if (usesSample()) {
    return { ok: true, data: SAMPLE_UPSKILL.find(({ id }) => id === skillId) };
  }
  const [profile, found, plan] = await Promise.all([
    loadProfile(),
    loadSkillCourses(skillId),
    loadSkillPlan(skillId),
  ]);
  if (!profile.ok) {
    return profile;
  }
  if (!plan.ok && !isMissing(plan)) {
    return plan;
  }
  const courses = found.ok ? found.data.courses : [];
  const mine = plan.ok ? plan.data.plan : undefined;
  const upskill = upskillOf(profile.data, skillId, courses, mine);
  const coursesFailed = !found.ok && !isMissing(found);
  return { ok: true, data: upskill && coursesFailed ? { ...upskill, coursesFailed } : upskill };
}

/** What the person's courses add up to. */
export async function loadTotals(): Promise<ApiResult<CourseTotals>> {
  if (usesSample()) {
    return { ok: true, data: totalsOf(sampleSummary(new Date())) };
  }
  const summary = await readMySummary();
  return summary.ok ? { ok: true, data: totalsOf(summary.data) } : summary;
}

/** What the person's courses add up to, and where they stand on each skill. */
export async function loadLearning(): Promise<ApiResult<Learning>> {
  if (usesSample()) {
    const courses = await loadTotals();
    return courses.ok
      ? { ok: true, data: { courses: courses.data, skills: SAMPLE_SKILLS } }
      : courses;
  }
  const [totals, profile] = await Promise.all([loadTotals(), loadProfile()]);
  if (!totals.ok) {
    return totals;
  }
  if (!profile.ok) {
    return profile;
  }
  return {
    ok: true,
    data: { courses: totals.data, skills: skillsOf(profile.data) },
  };
}

/** The accounts the person can connect. None while an admin has not set any up. */
export async function loadConnectors(): Promise<ApiResult<readonly Connector[]>> {
  if (usesSample()) {
    return { ok: true, data: SAMPLE_CONNECTORS };
  }
  const result = await listMyConnections();
  return result.ok ? { ok: true, data: result.data.items.map(connectorOf) } : result;
}

/** Since when the person's calendar app may read their due dates. Sample courses have no calendar. */
export const loadCalendarLink = async (): Promise<ApiResult<CalendarLink | undefined>> =>
  usesSample() ? { ok: true, data: undefined } : readCalendarLink();

/** Show the controls when the learner can change memory or delete remaining notes. */
export async function loadCoachMemory(): Promise<CoachMemory | undefined> {
  const result = usesSample() ? null : await readCoachMemory();
  return result?.ok && (result.data.available || result.data.hasNotes) ? result.data : undefined;
}

/** The emails and alerts the person gets. None when they cannot be read: the page stands without. */
export async function loadNoticeChoices(): Promise<NoticeChoices['items'] | undefined> {
  const answer = usesSample() ? null : await readNoticeChoices().catch(() => null);
  return answer?.ok && answer.data.items.length > 0 ? answer.data.items : undefined;
}
