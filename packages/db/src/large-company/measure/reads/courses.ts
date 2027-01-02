import {
  countCourseProgress,
  countCourses,
  lessonReport,
  listCourseCategories,
  listCourseLearners,
  listCourses,
  listKeptResults,
  listPersonCourses,
  moduleTotals,
  type CourseFilter,
  type CourseLearnersRequest,
} from '../../../courses/index.js';
import { type Database } from '../../../sign-in.js';
import { type UnitScope } from '../../../unit-scope.js';
import { videoFiles } from '../../../videos/index.js';
import { type Read, read } from '../read.js';
import { type Subjects } from '../subjects.js';

const PAGE = 25;
const LEARNERS_PAGE = 50;
const SECTION_COURSES = 4;

type Asked = Partial<Omit<CourseFilter, 'organisationId'>>;

// As `GET /courses` puts a page together.
async function coursesPage(db: Database, { organisationId }: UnitScope, asked: Asked = {}) {
  const filter = { ...asked, organisationId };
  const page = await listCourses(db, { ...filter, limit: PAGE });
  const files = page.items.flatMap(({ videoId }) => (videoId === null ? [] : [videoId]));
  await videoFiles(db, organisationId, files);
  await moduleTotals(db, page.items);
  return { page, total: await countCourses(db, filter) };
}

// As `GET /progress/courses` does.
async function reportPage(db: Database, scope: UnitScope, unitId?: string) {
  const { page } = await coursesPage(db, scope, { learnersIn: scope });
  return countCourseProgress(
    db,
    scope,
    page.items.map(({ id }) => id),
    unitId,
  );
}

// As `GET /progress/courses/:courseId/learners` does.
async function learnersPage(
  db: Database,
  { course }: Subjects,
  scope: UnitScope,
  asked: Partial<CourseLearnersRequest> = {},
) {
  const page = await listCourseLearners(db, {
    scope,
    courseId: course,
    limit: LEARNERS_PAGE,
    ...asked,
  });
  const ids = page?.items.map(({ enrolmentId }) => enrolmentId) ?? [];
  return [page, await listKeptResults(db, scope.organisationId, ids)];
}

// As `GET /progress/people/:id/courses` does.
async function personCourses(db: Database, scope: UnitScope, userId: string) {
  const page = await listPersonCourses(db, { scope, userId, limit: LEARNERS_PAGE });
  const ids = page?.items.map(({ enrolmentId }) => enrolmentId) ?? [];
  return [page, await listKeptResults(db, scope.organisationId, ids)];
}

const learners = (name: string, asked: Partial<CourseLearnersRequest> = {}) =>
  read(`course learners: ${name}`, 150, (db, subjects) =>
    learnersPage(db, subjects, subjects.everyone, asked),
  );

const LISTS: readonly Read[] = [
  read('courses: first page', 100, (db, { everyone }) => coursesPage(db, everyone)),
  read('courses: search', 100, (db, { everyone }) =>
    coursesPage(db, everyone, { search: 'safety' }),
  ),
  read('courses: mine', 100, (db, { everyone, author }) =>
    coursesPage(db, everyone, { madeBy: author }),
  ),
  read('courses: by category', 100, (db, { everyone }) =>
    listCourseCategories(db, everyone.organisationId, SECTION_COURSES),
  ),
];

const LEARNERS: readonly Read[] = [
  learners('first page'),
  learners('with removal review', { includeRemovalReview: true }),
  learners('finished', { status: 'finished' }),
  learners('late', { status: 'late' }),
  learners('not started', { status: 'not_started' }),
  read('course learners: of a division', 150, (db, subjects) =>
    learnersPage(db, subjects, subjects.everyone, { unitId: subjects.division }),
  ),
  read('course learners: of a group', 150, (db, subjects) =>
    learnersPage(db, subjects, subjects.everyone, { groupId: subjects.group }),
  ),
  read('course learners: manager of a team', 150, (db, subjects) =>
    learnersPage(db, subjects, subjects.ofTeam),
  ),
  read('course learners: late, manager of a division', 150, (db, subjects) =>
    learnersPage(db, subjects, subjects.ofDivision, { status: 'late' }),
  ),
];

const REPORTS: readonly Read[] = [
  read('analytics: courses', 300, (db, { everyone }) => reportPage(db, everyone)),
  read('analytics: courses of a division', 300, (db, { everyone, division }) =>
    reportPage(db, everyone, division),
  ),
  read('analytics: courses, manager of a division', 300, (db, { ofDivision }) =>
    reportPage(db, ofDivision),
  ),
  read('analytics: courses, manager of a team', 300, (db, { ofTeam }) => reportPage(db, ofTeam)),
  read('analytics: lessons of a course', 300, (db, { everyone: scope, course: courseId }) =>
    lessonReport(db, { scope, courseId }),
  ),
  read('person: courses', 100, (db, { everyone, busy }) => personCourses(db, everyone, busy)),
];

export const COURSE_READS: readonly Read[] = [...LISTS, ...LEARNERS, ...REPORTS];
