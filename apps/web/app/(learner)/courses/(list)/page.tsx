import { hasNoCourses } from '../../_courses/no-courses';
import { ACTIVE_COURSE } from '../../_courses/active-course';
import { findCourse } from '../../_home/active-course';
import { lastCourseOf } from '../../_home/last-course';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { loadCourses, loadDueDates, loadTotals } from '../../_learning/load';
import { currentTheme } from '../../_themes/current';
import { RememberEmpty } from '../../_themes/known-empty';
import { MY_COURSES_TITLE } from '../../_ui/routes';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle(MY_COURSES_TITLE);

/** The course in the address, else for a theme with totals the one they were in last, as its home. */
async function askedIn(inAddress: string | string[] | undefined): Promise<string | null> {
  if (typeof inAddress === 'string') {
    return inAddress;
  }
  const { showsTotals } = await currentTheme();
  return showsTotals ? (lastCourseOf(await loadTotals()) ?? null) : null;
}

// Only the first page is read here; with the active course; the list asks for each further page when the learner does.
export default learnerPage<Props>(async (_context, { searchParams }) => {
  const [result, asked] = await Promise.all([
    loadCourses(),
    searchParams?.then((params) => askedIn(params[ACTIVE_COURSE])) ?? askedIn(undefined),
  ]);
  if (!result.ok) {
    return learnerFailure(result.failure);
  }
  // It can be on a later page of the list, which nobody asked for yet.
  const askedCourse = asked === null ? null : await findCourse(asked, result.data.items);
  const { Courses } = await currentTheme();
  return (
    <>
      <Courses first={result.data} due={loadDueDates()} asked={asked} askedCourse={askedCourse} />
      <RememberEmpty screen="courses" isEmpty={hasNoCourses(result.data)} />
    </>
  );
});
