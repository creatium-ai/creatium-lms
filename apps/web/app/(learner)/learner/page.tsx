import { ACTIVE_COURSE } from '../_courses/active-course';
import { learnerFailure, learnerPage, learnerTitle } from '../_guard/learner-page';
import { loadLearnerHome } from '../_home/load';
import { currentTheme } from '../_themes/current';
import { RememberEmpty } from '../_themes/known-empty';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle<Props>('Home');

export default learnerPage<Props>(async (_context, { searchParams }) => {
  const course = (await searchParams)?.[ACTIVE_COURSE];
  const home = await loadLearnerHome(typeof course === 'string' && course ? course : undefined);
  if (!home.ok) {
    return learnerFailure(home.failure);
  }
  const { Home } = await currentTheme();
  const { skills, courses, active } = home.data;
  const isEmpty = skills.length === 0 && active === null;
  return (
    <>
      <Home home={home.data} />
      {courses === null ? null : <RememberEmpty screen="home" isEmpty={isEmpty} />}
    </>
  );
});
