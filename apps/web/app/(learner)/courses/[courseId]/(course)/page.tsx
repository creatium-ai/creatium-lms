import type { Me } from '../../../../_api/me';
import type { MyCourse } from '../../../../_api/my-course';
import { TermsFrom } from '../../../../_page/GlossaryMarks';
import { NewsProvider } from '../../../_announcements/CourseNews';
import { latestNews } from '../../../_announcements/latest';
import { loadDiscussionLink } from '../../../_community/DiscussionLink';
import { CourseView } from '../../../_course/CourseView';
import { ItemView } from '../../../_course/ItemView';
import { opensAs } from '../../../_course/outline-model';
import { readCourseOnce, readOutlineOnce } from '../../../_course/read';
import { courseRefused, PATHS } from '../../../_course/refused';
import { refusedOrElsewhere } from '../../../_course/refused-or-elsewhere';
import { GlossaryCard } from '../../../_glossary/GlossaryCard';
import { loadMyGlossary } from '../../../_glossary/load';
import { learnerPage, learnerTitle } from '../../../_guard/learner-page';
import { loadMyGrades } from '../../../_grades/load';
import { usesSample } from '../../../_home/uses-sample';
import { toCourse } from '../../../_learning/from-outline';
import { sampleCourse } from '../../../_learning/load';
import { currentTheme } from '../../../_themes/current';
import { LearnerMessage } from '../../../_ui/LearnerMessage';
import { loadWikiLink } from '../../../_wiki/load';

interface Props {
  params: Promise<{ courseId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const UNNAMED = 'Course';

export const generateMetadata = learnerTitle<Props>(async ({ params }) => {
  const { courseId } = await params;
  if (usesSample()) {
    return sampleCourse(courseId)?.title ?? UNNAMED;
  }
  const result = await readCourseOnce(courseId);
  return result.ok ? result.data.course.title : UNNAMED;
});

async function sampleOf(courseId: string) {
  const { Course } = await currentTheme();
  const course = sampleCourse(courseId);
  return course ? (
    <Course course={course} />
  ) : (
    <LearnerMessage kind="course_not_found" {...PATHS} />
  );
}

/** A course of several items is a list to choose from; one of a single item opens as that item. */
async function modulesOf({ course, groups }: MyCourse, openFailed: boolean) {
  const result = await readOutlineOnce(course.id);
  if (!result.ok) {
    return courseRefused(result.failure);
  }
  const outline = result.data;
  const { Course, Panel } = await currentTheme();
  const only = opensAs(outline);
  if (only === undefined) {
    return <Course course={{ ...toCourse(outline, course.description), groups }} />;
  }
  const about = course.description;
  return (
    <Panel>
      <ItemView outline={outline} itemId={only.id} {...{ about, openFailed }} paths={PATHS} />
    </Panel>
  );
}

/** A course that is one thing to play. */
async function wholeOf(course: MyCourse, openFailed: boolean) {
  const { Panel } = await currentTheme();
  return (
    <Panel>
      <CourseView course={course} paths={PATHS} openFailed={openFailed} />
    </Panel>
  );
}

/** What stands under a course, each part where the course has it. None of them ever fails. */
async function underOf(me: Me, courseId: string) {
  const [wiki, grades, glossary, discussion] = await Promise.all([
    loadWikiLink(courseId),
    loadMyGrades(courseId),
    loadMyGlossary(courseId),
    loadDiscussionLink(me, courseId),
  ]);
  const card = glossary && <GlossaryCard key={courseId} {...{ courseId, glossary }} />;
  return { terms: glossary?.terms ?? [], wiki, grades, card, discussion };
}

// The page only reads. A course starts, and completes, on what the learner does on it.
export default learnerPage<Props>(async ({ me }, { params, searchParams }) => {
  const { courseId } = await params;
  if (usesSample()) {
    return sampleOf(courseId);
  }
  const [result, news] = await Promise.all([readCourseOnce(courseId), latestNews(courseId)]);
  if (!result.ok) {
    return refusedOrElsewhere(result.failure, me, courseId);
  }
  const course = result.data;
  // Asked for beside the lessons.
  const under = underOf(me, course.course.id);
  const openFailed = (await searchParams).open === 'failed';
  // One that closed still lists its lessons, which open nothing.
  const hasLessons = (course.itemCounts?.total ?? 0) > 0;
  const shown =
    (course.available || course.ended) && hasLessons
      ? modulesOf(course, openFailed)
      : wholeOf(course, openFailed);
  const [page, { terms, wiki, grades, card, discussion }] = await Promise.all([shown, under]);
  return (
    <NewsProvider news={news}>
      <TermsFrom terms={terms}>{page}</TermsFrom>
      {wiki}
      {grades}
      {card}
      {discussion}
    </NewsProvider>
  );
});
