import type { ReactNode } from 'react';
import { readMyNotes } from '../../../_api/my-notes';
import { VisuallyHidden } from '../../../admin/_ui/parts';
import { RetryButton } from '../../../admin/_ui/StateActions';
import { hasNoCourses } from '../../_courses/no-courses';
import { loadOffers } from '../../_courses/load-offers';
import { NO_OFFERS } from '../../_courses/offers';
import { ACTIVE_COURSE } from '../../_courses/active-course';
import { askedCourse } from '../../_courses/asked-course';
import { findCourse } from '../../_home/active-course';
import { learnerFailure, learnerPage, learnerTitle } from '../../_guard/learner-page';
import { NotesLink } from '../../_notes/NotesLink';
import { loadCourses, loadDueDates } from '../../_learning/load';
import { currentTheme } from '../../_themes/current';
import { RememberEmpty } from '../../_themes/known-empty';
import type { LearnerTheme } from '../../_themes/types';
import { MY_COURSES_TITLE } from '../../_ui/routes';
import { WithCodes } from '../../_courses/WithCodes';
import { enroll, joinWithCode } from './actions';
import { OffersFocus } from './OffersFocus';

/** Somebody taken off all their courses still has what they wrote there. */
async function wayToNotes(hasNoCourse: boolean): Promise<ReactNode> {
  const notes = hasNoCourse ? await readMyNotes() : null;
  return notes?.ok && notes.data.items.length > 0 ? <NotesLink /> : null;
}

interface Props {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}

export const generateMetadata = learnerTitle(MY_COURSES_TITLE);

function OffersFailed({ Panel }: Pick<LearnerTheme, 'Panel'>) {
  return (
    <Panel>
      <div role="alert">
        <p>We could not load the courses you can join.</p>
        <RetryButton statusAlign="start" />
      </div>
    </Panel>
  );
}

// Read the first page and the active course. The learner can ask for more.
export default learnerPage<Props>(async ({ me }, { searchParams }) => {
  const inAddress = (await searchParams)?.[ACTIVE_COURSE];
  const reading = loadCourses(true);
  const [result, asked, offers] = await Promise.all([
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
  const listed = offers ?? NO_OFFERS;
  const empty = hasNoCourses(result.data, listed);
  return (
    <>
      {offers === null ? <OffersFailed Panel={Panel} /> : null}
      {offers === null && empty ? (
        <VisuallyHidden as="h1">{MY_COURSES_TITLE}</VisuallyHidden>
      ) : (
        <WithCodes join={joinWithCode} hasCodes={listed.hasCodes === true}>
          <Courses
            first={result.data}
            due={loadDueDates()}
            asked={asked}
            askedCourse={found}
            offers={listed}
            enroll={enroll}
          />
        </WithCodes>
      )}
      {await wayToNotes(empty)}
      <OffersFocus failed={offers === null} />
      <RememberEmpty screen="courses" isEmpty={offers !== null && empty} />
    </>
  );
});
