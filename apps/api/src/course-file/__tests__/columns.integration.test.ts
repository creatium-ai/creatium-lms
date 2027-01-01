import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type Actor } from '../../__tests__/world.js';
import { type CourseWorld, openCourseWorld } from './course-world.js';

const { courseItems, courseModules, courses } = schema;

/**
 * What a course from a file does not have from the first one. Each column that is not here has to
 * come along: a new one fails this test until it is in the file, or here with a reason.
 */
const NOT_FROM_THE_FILE = {
  courses: {
    id: 'its own',
    organisationId: 'the company that brings it in',
    published: 'a draft again',
    modulesRevision: 'nobody has changed it yet',
    createdAt: 'its own',
    updatedAt: 'its own',
    coverVersion: 'the picture comes along, under an id of its own',
    videoId: 'the video comes along, under an id of its own',
    ltiToolId: 'a tool is registered in each LMS',
    outlineLayout: 'the list of modules again: the file has no place for it yet',
  },
  modules: {
    id: 'its own',
    organisationId: 'the company that brings it in',
    courseId: 'its own',
    createdAt: 'its own',
    updatedAt: 'its own',
  },
  items: {
    id: 'its own',
    organisationId: 'the company that brings it in',
    courseId: 'its own',
    moduleId: 'its own',
    libraryItemId: 'the library is not in the file',
    ltiToolId: 'a tool is registered in each LMS',
    pageId: 'the page comes along, under an id of its own',
    videoId: 'the video comes along, under an id of its own',
    fileId: 'the file comes along, under an id of its own',
    removedAt: 'what was taken out is not in the file',
    createdAt: 'its own',
    updatedAt: 'its own',
  },
} as const;
type Row = Record<string, unknown>;

let w: CourseWorld;
let author: Actor;

beforeAll(async () => {
  w = await openCourseWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

/** The rows of a course in the order an author sees them. */
async function rowsOf(courseId: string): Promise<Record<keyof typeof NOT_FROM_THE_FILE, Row[]>> {
  const of = eq(courseItems.courseId, courseId);
  const modules = await w.db
    .select()
    .from(courseModules)
    .where(eq(courseModules.courseId, courseId))
    .orderBy(courseModules.position);
  const items = await w.db.select().from(courseItems).where(of).orderBy(courseItems.position);
  return {
    courses: await w.db.select().from(courses).where(eq(courses.id, courseId)),
    modules,
    items: modules.flatMap(({ id }) => items.filter(({ moduleId }) => moduleId === id)),
  };
}

const kept = (rows: Row[], left: object) =>
  rows.map((row) => Object.fromEntries(Object.entries(row).filter(([name]) => !(name in left))));

describe('every column of a course', () => {
  it.each(['wholeCourse', 'videoCourse', 'filmLessons', 'fileLessons'] as const)(
    'comes along with it, or is left out for a reason: %s',
    async (make) => {
      const first = make === 'wholeCourse' ? await w.wholeCourse(author) : await w[make]();
      const { course } = await w.bringIn(author, await w.download(author, first));
      const [before, after] = [await rowsOf(first), await rowsOf(course.id)];
      for (const table of ['courses', 'modules', 'items'] as const) {
        const left = NOT_FROM_THE_FILE[table];
        expect(kept(after[table], left)).toEqual(kept(before[table], left));
      }
      expect(after.courses[0].coverVersion !== null).toBe(before.courses[0].coverVersion !== null);
      const plays = ({ videoId, fileId }: Row) => [videoId !== null, fileId !== null];
      expect(after.items.map(plays)).toEqual(before.items.map(plays));
      expect(after.courses[0].videoId !== null).toBe(before.courses[0].videoId !== null);
    },
  );

  it('that is left out is still one', () => {
    const tables = { courses, modules: courseModules, items: courseItems };
    for (const [name, left] of Object.entries(NOT_FROM_THE_FILE)) {
      const columns = Object.keys(tables[name as keyof typeof tables]);
      expect(columns).toEqual(expect.arrayContaining(Object.keys(left)));
    }
  });
});
