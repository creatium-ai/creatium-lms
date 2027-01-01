import { redirect } from 'next/navigation';
import { fetchMyWiki } from '../../../../_api/course-wiki';
import { readCourseOnce } from '../../../_course/read';
import { courseRefused, PATHS } from '../../../_course/refused';
import { learnerPage, learnerTitle } from '../../../_guard/learner-page';
import { usesSample } from '../../../_home/uses-sample';
import { currentTheme } from '../../../_themes/current';
import { LearnerMessage } from '../../../_ui/LearnerMessage';
import { coursePath, WIKI_TITLE } from '../../../_ui/routes';
import { WikiPage } from '../../../_wiki/WikiPage';

interface Props {
  params: Promise<{ courseId: string }>;
}

export const generateMetadata = learnerTitle(WIKI_TITLE);

/** What the authors of a course keep up to date. It only reads, and counts for nothing. */
export default learnerPage<Props>(async (_context, { params }) => {
  const { courseId } = await params;
  if (usesSample()) {
    redirect(coursePath(courseId));
  }
  const [course, wiki] = await Promise.all([readCourseOnce(courseId), fetchMyWiki(courseId)]);
  if (!course.ok) {
    return courseRefused(course.failure);
  }
  // Nothing is written, or the course closed: then there is no such page for this person.
  const isGone = wiki.ok ? wiki.data.page === null : wiki.failure.status === 404;
  if (isGone) {
    return <LearnerMessage kind="page_not_found" {...PATHS} />;
  }
  if (!wiki.ok) {
    return courseRefused(wiki.failure);
  }
  const { Panel } = await currentTheme();
  const { id, title } = course.data.course;
  return (
    <Panel>{wiki.data.page && <WikiPage course={{ id, title }} page={wiki.data.page} />}</Panel>
  );
});
