import { ACTIVE_COURSE } from '../_courses/active-course';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { loadLearnerHome } from '../_home/load';
import type { LearnerHome } from '../_home/model';
import { loadTotals } from '../_learning/load';
import { currentTheme } from '../_themes/current';
import { RememberEmpty } from '../_themes/known-empty';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>('Home');

/** Asked only for a theme that shows them. The home stands without them when they do not come. */
async function totalsInTheme(): Promise<Pick<LearnerHome, 'totals'>> {
  const { showsTotals } = await currentTheme();
  if (!showsTotals) {
    return {};
  }
  const totals = await loadTotals();
  return { totals: totals.ok ? totals.data : null };
}

export default learnerPage<Props>(async (_context, { searchParams }) => {
  const course = (await searchParams)?.[ACTIVE_COURSE];
  const { Home, opensOnSoonest } = await currentTheme();
  const asked = typeof course === 'string' && course ? course : undefined;
  const [home, totals] = await Promise.all([
    loadLearnerHome({ asked, bySoonest: opensOnSoonest }),
    totalsInTheme(),
  ]);
  if (!home.ok) {
    return learnerFailure(home.failure);
  }
  const { skills, courses, active } = home.data;
  const isEmpty = skills.length === 0 && active === null;
  return (
    <>
      <Home home={{ ...home.data, ...totals }} />
      {courses === null ? null : <RememberEmpty screen="home" isEmpty={isEmpty} />}
    </>
  );
});
