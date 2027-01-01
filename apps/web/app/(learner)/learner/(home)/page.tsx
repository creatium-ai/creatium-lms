import { Suspense } from 'react';
import { ACTIVE_COURSE } from '../../_courses/active-course';
import { loadOffers } from '../../_courses/load-offers';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { lastCourseOf } from '../../_home/last-course';
import { dueCourses } from '../../_home/due-reminders';
import { HomeReminders } from '../../_themes/_shared/HomeReminders';
import { loadLearnerHome, loadOlderDue } from '../../_home/load';
import type { ApiResult } from '../../../_api/call';
import type { Me } from '../../../_api/me';
import type { LearnerHome } from '../../_home/model';
import type { CourseTotals } from '../../_learning/model';
import { loadTotals } from '../../_learning/load';
import { currentTheme } from '../../_themes/current';
import { RememberEmpty } from '../../_themes/known-empty';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>('Home');

async function Reminders({ home }: { home: LearnerHome }) {
  const older = home.hasMore ? await loadOlderDue() : [];
  const reminders = dueCourses([...(home.courses ?? []), ...older], home.active);
  return reminders.length > 0 ? <HomeReminders courses={reminders} now={Date.now()} /> : null;
}

/** The home stands without the numbers when they do not come. */
const withTotals = (home: LearnerHome, totals?: ApiResult<CourseTotals>): LearnerHome =>
  totals === undefined ? home : { ...home, totals: totals.ok ? totals.data : null };

/** Only someone who never had a course is told: the others know the way to the list. */
async function canJoinFirst({ active, courses, hasHistory }: LearnerHome, me: Me) {
  if (active !== null || courses === null || hasHistory) {
    return false;
  }
  return ((await loadOffers(me))?.items.length ?? 0) > 0;
}

export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const course = (await searchParams)?.[ACTIVE_COURSE];
  const { Home, opensOnSoonest, showsTotals } = await currentTheme();
  const asked = typeof course === 'string' && course ? course : undefined;
  // Asked only for a theme that shows them.
  const adding = showsTotals ? loadTotals() : undefined;
  const [home, totals] = await Promise.all([
    loadLearnerHome({ asked, bySoonest: opensOnSoonest, last: adding?.then(lastCourseOf) }),
    adding,
  ]);
  if (!home.ok) {
    return learnerFailure(home.failure);
  }
  const { skills, courses, active } = home.data;
  const hasOffers = await canJoinFirst(home.data, me);
  const isEmpty = skills.length === 0 && active === null;
  return (
    <>
      <Home home={{ ...withTotals(home.data, totals), hasOffers }} />
      <Suspense fallback={null}>
        <Reminders home={home.data} />
      </Suspense>
      {courses === null ? null : <RememberEmpty screen="home" isEmpty={isEmpty} />}
    </>
  );
});
