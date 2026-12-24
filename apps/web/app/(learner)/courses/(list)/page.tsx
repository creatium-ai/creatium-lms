import { hasNoCourses } from '../../_courses/no-courses';
import { ACTIVE_COURSE } from '../../_courses/active-course';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { loadCourses, loadDueDates } from '../../_learning/load';
import { loadNextCourse, loadPaths } from '../../_learning/paths';
import { currentTheme } from '../../_themes/current';
import { RememberEmpty } from '../../_themes/known-empty';
import { MY_COURSES_TITLE } from '../../_ui/routes';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle(MY_COURSES_TITLE);

// Only the first page is read here; the list asks for each further page when the learner does.
export default learnerPage<Props>(async (_context, { searchParams }) => {
  const [result, paths] = await Promise.all([loadCourses(), loadPaths()]);
  if (!result.ok) {
    return learnerFailure(result.failure);
  }
  const next = await loadNextCourse(result.data, paths);
  const asked = (await searchParams)?.[ACTIVE_COURSE];
  const { Courses } = await currentTheme();
  return (
    <>
      <Courses
        first={result.data}
        due={loadDueDates()}
        asked={typeof asked === 'string' ? asked : null}
        {...{ paths, next }}
      />
      <RememberEmpty screen="courses" isEmpty={hasNoCourses(result.data)} />
    </>
  );
});
