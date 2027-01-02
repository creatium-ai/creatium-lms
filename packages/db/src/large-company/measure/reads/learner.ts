import {
  findActiveCourse,
  findMyCourse,
  findMyOutline,
  hasCatalog,
  listMyCourses,
  readMySummary,
} from '../../../courses/index.js';
import { listMyPaths } from '../../../learning-paths/index.js';
import { type Database } from '../../../sign-in.js';
import { type Read, read } from '../read.js';
import { type Subjects } from '../subjects.js';

const PAGE = 25;
const PATHS = 100;
const SUMMARY = { months: 6, recent: 4, dueSoonDays: 14 };

const as = ({ everyone: { organisationId } }: Subjects, userId: string) => ({
  organisationId,
  userId,
});

// As the learner's home asks: their courses and the one they picked, their paths, their figures.
async function home(db: Database, learner: { organisationId: string; userId: string }) {
  const { organisationId, userId: id } = learner;
  return [
    await hasCatalog(db, { organisationId, id }),
    await listMyCourses(db, { ...learner, limit: PAGE, includePathDates: true }),
    await findActiveCourse(db, learner),
    await listMyPaths(db, learner, { limit: PATHS }),
    await readMySummary(db, { ...learner, ...SUMMARY, asOf: new Date() }),
  ];
}

export const LEARNER_READS: readonly Read[] = [
  read('learner: home', 100, (db, subjects) => home(db, as(subjects, subjects.typical))),
  read('learner: home with many courses', 150, (db, subjects) =>
    home(db, as(subjects, subjects.busy)),
  ),
  read('learner: course page', 100, async (db, subjects) => {
    const asked = { ...as(subjects, subjects.busy), courseId: subjects.course };
    return [await findMyCourse(db, asked), await findMyOutline(db, asked)];
  }),
];
