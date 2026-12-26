import { describe, expect, it } from 'vitest';
import { findingsIn } from './course-reads.js';

// What the look for reads of courses sees: each way the source could write one.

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
    ['a table in a variable', 'const a = (db) => { const t = courses; db.select().from(t); };'],
    [
      'a table picked from a list',
      'const ALL = { one: { it: scormPackages } }; const a = (db, k) => { const t = ALL[k].it as typeof scormPackages; db.select().from(t); };',
    ],
    [
      'a table taken out of a list',
      'const ALL = { it: courses }; const a = (db) => { const { it: t } = ALL; db.select().from(t); };',
    ],
    ['every table of a list', 'const a = (db) => { for (const t of [courses]) db.delete(t); };'],
    ['a table given as a type', 'const a = (db, t: typeof courses) => db.select().from(t);'],
    [
      'a type with a name',
      'type P = typeof schema.cmi5Packages | null; const a = (db, t: P) => db.select().from(t);',
    ],
    [
      'a table handed to a function of the file',
      'const n = (db, t: PgTable) => db.$count(t); const a = (db) => n(db, courses);',
    ],
    ['an alias', "const c = alias(courses, 'c'); const a = (db) => db.select().from(c);"],
    ['an alias in place', "const a = (db) => db.select().from(alias(schema.courses, 'c'));"],
    ['the relational way', 'const a = (db) => db.query.courses.findMany();'],
    ['the relational way for one', 'const a = (db) => db.query.courseItems.findFirst();'],
    ['a right join', 'const a = (db) => db.select().from(users).rightJoin(courses, on);'],
    ['a full join', 'const a = (db) => db.select().from(users).fullJoin(courses, on);'],
    ['a cross join', 'const a = (db) => db.select().from(users).crossJoin(courses);'],
    ['a lateral join', 'const a = (db) => db.select().from(users).leftJoinLateral(courses, on);'],
    [
      'every course beside the enrolments',
      'const a = (db) => db.select().from(enrolments).rightJoin(courses, on);',
    ],
    ['the same in SQL', 'const a = sql`select 1 from enrolments e full join courses c on true`;'],
    ['a name in SQL by its call', "const a = sql`select 1 from ${sql.identifier('courses')}`;"],
    ['SQL as it is', "const a = (db) => db.execute(sql.raw('delete from course_items'));"],
    [
      'a name that is put together',
      'const a = (of) => sql`select 1 from ${sql.identifier(`${of}_packages`)}`;',
    ],
    [
      'a name that the type gives',
      "const a = (t: 'scorm_packages') => sql`select 1 from ${sql.identifier(t)}`;",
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

  it.each([
    ['a column in a variable', 'const { id } = courses; const a = (db) => db.select().from(id);'],
    ['a row type', 'const a = (db, one: typeof courses.$inferSelect) => db.select().from(one);'],
    [
      'a found row',
      'const a = async (db) => { const found = await db.select().from(users); db.update(found); };',
    ],
    [
      'text under the name a table has elsewhere',
      'const one = (t: typeof courses) => t; const a = (t: string) => sql`from ${sql.identifier(t)}`;',
    ],
  ])('takes %s for no table', (_what, source) => {
    expect(isSafe(source)).toEqual([]);
  });

  it('leaves alone what only adds a course, or names a column', () => {
    expect(isSafe('const a = (db) => db.insert(courses).values(one);')).toEqual([]);
    expect(isSafe('const a = sql`courses.title`;')).toEqual([]);
  });
});
