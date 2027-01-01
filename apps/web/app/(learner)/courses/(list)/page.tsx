import { VisuallyHidden } from '../../../admin/_ui/parts';
import { RetryButton } from '../../../admin/_ui/StateActions';
import { hasNoCourses } from '../../_courses/no-courses';
import { ACTIVE_COURSE } from '../../_courses/active-course';
import { askedCourse } from '../../_courses/asked-course';
import { findCourse } from '../../_home/active-course';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { loadCourses, loadDueDates } from '../../_learning/load';
import { currentTheme } from '../../_themes/current';
import { RememberEmpty } from '../../_themes/known-empty';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { WithCodes } from '../../_courses/WithCodes';
import { enroll, joinWithCode } from './actions';
import { loadOffers } from './load-offers';

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle(MY_COURSES_TITLE);

function OffersFailed() {
  return (
    <div role="alert">
      <p>We could not load the courses you can join.</p>
      <RetryButton statusAlign="start" />
    </div>
  );
}

// Read the first page and the active course. The learner can ask for more.
export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const inAddress = (await searchParams)?.[ACTIVE_COURSE];
  const reading = loadCourses(true);
  const [result, asked, offered] = await Promise.all([
    reading,
    askedCourse(inAddress, reading),
    loadOffers(me),
  ]);
  if (!result.ok) {
    return learnerFailure(result.failure);
  }
  // It can be on a later page of the list, which nobody asked for yet.
  const found = asked === null ? null : await findCourse(asked, result.data.items);
  const { Courses, Panel } = await currentTheme();
  const { offers, hasCodes } = offered ?? { offers: [], hasCodes: false };
  const empty = hasNoCourses(result.data, offers);
  return (
    <>
      {offered === null ? (
        <Panel>
          <OffersFailed />
        </Panel>
      ) : null}
      {offered === null && empty ? (
        <VisuallyHidden as="h1">{MY_COURSES_TITLE}</VisuallyHidden>
      ) : (
        <WithCodes join={joinWithCode} hasCodes={hasCodes}>
          <Courses
            first={result.data}
            due={loadDueDates()}
            asked={asked}
            askedCourse={found}
            offers={offers}
            enroll={enroll}
          />
        </WithCodes>
      )}
      <RememberEmpty screen="courses" isEmpty={offered !== null && empty} />
    </>
  );
});
