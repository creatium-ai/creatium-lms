import 'server-only';
import type { MyCourse } from '../../_api/my-course';
import { readCourseOnce, readOutlineOnce } from '../_course/read';
import { toCourseRow } from '../_courses/course-row';
import { toCourse } from '../_learning/from-outline';
import { sampleCourse } from '../_learning/load';
import { nextItemOf, nextOpening, type Course } from '../_learning/model';
import { coursePath, upskillPath } from '../_ui/routes';
import { shownPercent } from './course-cards';
import { homeModules } from './home-modules';
import type { HomeCourse } from './model';
import { usesSample } from './uses-sample';

const ACTION: Readonly<Record<MyCourse['state'], HomeCourse['action']>> = {
  not_started: 'Start',
  in_progress: 'Continue',
  completed: 'Open',
};

/** This course, also when it is not among those read. Null when the person cannot open it. */
export async function findCourse(
  courseId: string,
  read: readonly MyCourse[],
): Promise<MyCourse | null> {
  const known = read.find(({ course }) => course.id === courseId);
  if (known === undefined && !usesSample()) {
    const answer = await readCourseOnce(courseId);
    return answer.ok && answer.data.available ? answer.data : null;
  }
  return known?.available ? known : null;
}

/** What the course is made of: undefined when it holds one thing, null when it could not be read. */
async function contentOf({ course, itemCounts }: MyCourse): Promise<Course | null | undefined> {
  if (usesSample()) {
    return sampleCourse(course.id);
  }
  if ((itemCounts?.total ?? 0) === 0) {
    return undefined;
  }
  const outline = await readOutlineOnce(course.id);
  return outline.ok ? toCourse(outline.data, course.description) : null;
}

function partsOf(content: Course | null | undefined): Pick<HomeCourse, 'unit' | 'modules'> {
  if (content) {
    return homeModules(content);
  }
  return { unit: 'Modules', modules: content === null ? null : [] };
}

/**
 * The lesson to go on with, or when the next one opens. A finished course opens whole, and one of a
 * single item opens as that item on its own page.
 */
function aheadIn(
  content: Course | null | undefined,
  modules: HomeCourse['modules'],
): Pick<HomeCourse, 'next' | 'opensAt'> {
  if (!content) {
    return {};
  }
  const opensAt = nextOpening(content);
  return { next: modules?.length ? nextItemOf(content) : undefined, ...(opensAt && { opensAt }) };
}

/** The course the home opens on, with its modules and the lesson to go on with. */
export async function homeCourseOf(mine: MyCourse): Promise<HomeCourse> {
  const { id, title } = mine.course;
  const row = toCourseRow(mine);
  const content = await contentOf(mine);
  const parts = partsOf(content);
  const { next, opensAt } = aheadIn(row.state === 'completed' ? null : content, parts.modules);
  return {
    id,
    title,
    cover: row.cover,
    state: row.state,
    percent: shownPercent(row),
    added: row.added,
    // Nothing can be started or gone on with: its page tells what opens when.
    action: opensAt ? 'Open' : ACTION[row.state],
    ...(opensAt && { opensAt }),
    href: next?.href ?? coursePath(id),
    upskillHref: upskillPath(id),
    ...parts,
    about: row.kind ?? undefined,
    next,
  };
}
