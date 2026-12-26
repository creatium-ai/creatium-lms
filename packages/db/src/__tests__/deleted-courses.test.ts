import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { findingsIn, sourcesIn } from './course-reads.js';

// A deleted course is kept for a month, and nobody may find it. So every statement that reads or
// changes courses, or what hangs from them, has `notDeleted`, or goes through an enrolment, which
// a deleted course never has. The others are here, each with the reason why it needs neither.
const NEEDS_NEITHER: Record<string, string[]> = {
  'the caller holds the course, and found it with the condition': [
    'courses/copy/contents.ts itemsIn',
    'courses/copy/contents.ts modulesIn',
    'courses/cover.ts dropPicture',
    'courses/cover.ts removeCoursePicture',
    'courses/delete.ts deleteCourse',
    'courses/modules/lessons.ts addModules',
    'courses/modules/lessons.ts noRoom',
    'courses/modules/lessons.ts placeLessons',
    'courses/modules/packages.ts addItem',
    'courses/modules/packages.ts changeItem',
    'courses/modules/publish.ts publishModules',
    'courses/modules/restore.ts lastModule',
    'courses/modules/restore.ts putBack',
    'courses/modules/restore.ts removedItem',
    'courses/modules/revision.ts nextRevision',
    'courses/modules/write.ts divide',
    'courses/modules/write.ts removeItems',
    'courses/modules/write.ts writePlan',
    'courses/cmi5/packages.ts nextVersion',
    'courses/scorm/insert.ts nextVersion',
    'lesson-pages/change.ts savePage',
    'lesson-pages/copy.ts copyPage',
  ],
  'it looks for the course first, with the condition': [
    'courses/modules/removed.ts listRemovedItems',
  ],
  'part of a launch, which holds the course and needs an enrolment': [
    'courses/attempt-content.ts AN_ITEM',
    'courses/attempt-content.ts THE_COURSE',
    'courses/cmi5/launch.ts begun',
    'courses/cmi5/launch.ts newestPackage',
    'courses/items/launch.ts findItem',
    'courses/items/launch.ts writeAttempt',
    'courses/scorm/launch.ts keptData',
    'courses/scorm/launch.ts newestPackage',
    'lti/launches.ts spendLtiStart',
  ],
  'part of a read of an enrolment, or after one': [
    'courses/due.ts dueOfEnrolment',
    'courses/items/outline.ts modulesOf',
    'courses/my-course.ts itemCounts',
    'lesson-pages/pictures.ts findMyLessonPicture',
    'lesson-search/search.ts found',
  ],
  'only published courses, and the database lets no deleted one be published': [
    'learning-paths/mine.ts NEXT_COURSE',
    'learning-paths/mine.ts findMyPath',
    'learning-paths/standing.ts PROGRESS',
    'lesson-pages/change.ts isLive',
    'mail-queue/sendable.ts mayBeTold',
  ],
  'only courses that a rule names, and a deleted one took its rules along': [
    'enrolment-rules/circle.ts circleOf',
    'enrolment-rules/read.ts namedRules',
  ],
  'files are kept, and counted, for as long as the course can come back': [
    'company-storage.ts companyStorageBytes',
    'company-storage.ts replacedBytes',
    'company-storage.ts videoBytes',
    'lesson-pages/copy.ts isPageTaken',
    'lesson-pages/sweep.ts sweepPages',
    'videos/sweep.ts claimVideoGarbage',
  ],
  'it is the condition for pages and pictures itself': [
    'lesson-pages/findable.ts isInCourse',
    'lesson-pages/findable.ts isOnPage',
  ],
  'it is about deleted courses, too': [
    // A lesson taken out of a course that was deleted since does not wait for the course.
    'courses/modules/removed.ts deleteOldItems',
    'courses/modules/removed.ts oldOnes',
    // Its files must stay when it was made and deleted before anyone heard of it.
    'courses/file/once.ts courseAfterFailure',
    'courses/import-drafts.ts importAll',
    'courses/delete-for-good.ts removeHeld',
    'lesson-pages/gone.ts pagesAreGone',
    'videos/captions.ts isPlayedBy',
    // One can come back, and be published, before the page of it is written.
    'lesson-pages/change.ts holdCourseOf',
    // They move to another LMS with the rest, and can be brought back there.
    'move/course-tables.ts COURSE_TABLES',
    // What happened to a person keeps its name in the file of their data.
    'person-data/names.ts courseTitle',
    'person-data/names.ts itemTitle',
  ],
};

const SOURCE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const open = sourcesIn(SOURCE)
  .flatMap(({ name, source }) => findingsIn(name, source))
  .filter(({ isSafe }) => !isSafe);

describe('a statement that could find a deleted course', () => {
  it('has `notDeleted`, or a reason why not', () => {
    const known = Object.values(NEEDS_NEITHER).flat();
    const found = [...new Set(open.map(({ where }) => where))];
    expect(found.toSorted()).toEqual(known.toSorted());
  });
});

describe('the look at the source', () => {
  const isSafe = (source: string) => findingsIn('a.ts', source).map((one) => one.isSafe);

  it.each([
    ['a read', 'const a = (db) => db.select().from(courses).where(eq(courses.id, id));'],
    ['a read by its schema', 'const a = (db) => db.select().from(schema.courses);'],
    ['a count', 'const a = (db) => db.$count(courses, eq(courses.organisationId, id));'],
    ['a change', 'const a = (db) => db.update(courses).set({ title });'],
    ['what hangs from a course', 'const a = (db) => db.select().from(courseItems);'],
    ['SQL by hand', 'const a = sql`select 1 from users u, courses c where c.id = ${id}`;'],
    ['a table filled in', 'const a = sql`select 1 from ${courses}`;'],
    [
      'an enrolment that may be missing',
      'const a = (db) => db.select().from(courses).leftJoin(enrolments, on);',
    ],
    [
      'a condition of another statement',
      'function a(db) { db.select().from(courses).where(notDeleted); db.select().from(courses); }',
    ],
  ])('sees %s', (_what, source) => {
    expect(isSafe(source)).toContain(false);
  });

  it.each([
    ['the condition', 'const a = (db) => db.select().from(courses).where(and(mine, notDeleted));'],
    [
      'the condition under a name of its own',
      'const mine = and(b, notDeleted); const a = (db) => db.select().from(courses).where(mine);',
    ],
    ['the condition in SQL', "const a = sql`select 1 from courses c where ${notDeletedIn('c')}`;"],
    ['an enrolment', 'const a = (db) => db.select().from(enrolments).innerJoin(courses, on);'],
    ['an enrolment in SQL', 'const a = sql`select 1 from enrolments e join courses c on true`;'],
  ])('is content with %s', (_what, source) => {
    expect(isSafe(source)).toEqual([true]);
  });

  it('leaves alone what only adds a course, or names a column', () => {
    expect(isSafe('const a = (db) => db.insert(courses).values(one);')).toEqual([]);
    expect(isSafe('const a = sql`courses.title`;')).toEqual([]);
  });
});
