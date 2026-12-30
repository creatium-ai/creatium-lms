import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  ASSIGN_FILE_LIMITS,
  AssignFileCheckResponse,
  endOfDay,
  ErrorBody,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { deactivate, seedCourse, seedPerson } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

const { courses, enrolments } = schema;
const CHECK = '/enrolments/spreadsheet/check';
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);

let w: World;
let admin: Actor;
let org: string;

beforeAll(async () => {
  w = await openWorld();
});
beforeEach(async () => {
  const [row] = await w.db.insert(schema.organisations).values({ name: 'Oak' }).returning();
  org = row.id;
  admin = await w.actor(['admin'], org);
});
afterAll(() => w.close());

const csv = (...lines: string[]): string =>
  ['email,course,due date,access ends', ...lines].join('\n');
const send = (file: string | Buffer, caller = admin) =>
  caller.upload(CHECK, Buffer.from(file), 'text/csv', 'post');
const check = async (file: string, caller = admin) => {
  const res = await send(file, caller);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return AssignFileCheckResponse.parse(res.body);
};
const said = ({ rows }: AssignFileCheckResponse) =>
  Object.fromEntries(rows.map((row) => [row.line, row.reason ?? row.outcome]));
const person = (email: string, status: 'active' | 'invited' = 'active') =>
  seedPerson(w.db, org, { email, status });
type Held = Partial<typeof enrolments.$inferInsert>;
const give = (userId: string, courseId: string, held: Held = {}) =>
  w.db.insert(enrolments).values({ organisationId: org, userId, courseId, ...held });

describe('who may check a file', () => {
  it.each(['author', 'manager', 'auditor'] as const)('not an %s', async (role) => {
    expect((await send(csv('a@example.test,Fire'), await w.actor([role], org))).status).toBe(403);
  });

  it('nobody without a role', async () => {
    expect((await send(csv('a@example.test,Fire'), await w.actor([], org))).status).toBe(403);
  });
});

describe('checking a file', () => {
  it('says what is wrong with each line, those first', async () => {
    await person('ana@example.test');
    const gone = await person('gone@example.test');
    await deactivate(w.db, gone);
    await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title: 'Twice' });
    await seedCourse(w.db, org, { title: 'twice' });
    await seedCourse(w.db, org, { title: 'Deleted', published: false, deletedAt: new Date() });

    const answer = await check(
      csv(
        'ana@example.test,Fire',
        ',Fire',
        'nobody@example.test,Fire',
        'gone@example.test,Fire',
        'ana@example.test,',
        'ana@example.test,No such course',
        'ana@example.test,Deleted',
        'ana@example.test,Twice',
        'ANA@example.test,FIRE',
        'ana@example.test,Fire,,,more',
      ),
    );

    expect(said(answer)).toEqual({
      2: 'new',
      3: 'no_person',
      4: 'unknown_person',
      5: 'deactivated',
      6: 'no_course',
      7: 'unknown_course',
      8: 'unknown_course',
      9: 'ambiguous_course',
      10: 'duplicate',
      11: 'extra_cells',
    });
    expect(answer.counts).toEqual({ new: 1, returns: 0, also: 0, existing: 0, refused: 9 });
    expect(answer.rows.map(({ line }) => line)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 2]);
    expect(answer.rows.find(({ line }) => line === 10)?.otherLine).toBe(2);
  });

  it('holds the days against today, in UTC', async () => {
    await person('ana@example.test');
    for (const title of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) {
      await seedCourse(w.db, org, { title });
    }
    const [yesterday, today, later, last] = [-1, 0, 10, 20].map(dayFromNow);
    const answer = await check(
      csv(
        `ana@example.test,A,${today},${today}`,
        `ana@example.test,B,${yesterday},`,
        `ana@example.test,C,,${yesterday}`,
        `ana@example.test,D,${last},${later}`,
        'ana@example.test,E,soon,',
        'ana@example.test,F,,soon',
        'ana@example.test,G,3/4/2999,',
        `ana@example.test,H,${later},${last}`,
      ),
    );
    expect(said(answer)).toEqual({
      2: 'new',
      3: 'due_passed',
      4: 'end_passed',
      5: 'due_after_end',
      6: 'bad_due',
      7: 'bad_end',
      8: 'unclear_date',
      9: 'new',
    });
    expect(answer.rows.at(-1)).toMatchObject({ line: 9, due: later, ends: last });
  });

  it('tells what they have already from what they had and what a group gives them', async () => {
    const ana = await person('ana@example.test');
    const [has, had, byRule, done] = await Promise.all(
      ['Has', 'Had', 'By rule', 'Done'].map((title) => seedCourse(w.db, org, { title })),
    );
    await give(ana, has);
    await give(ana, had, { removedAt: new Date() });
    await give(ana, byRule, { byHand: false });
    await give(ana, done, { completedAt: new Date() });

    const answer = await check(
      csv(...['Has', 'Had', 'By rule', 'Done'].map((title) => `ana@example.test,${title}`)),
    );

    expect(said(answer)).toEqual({ 2: 'existing', 3: 'returns', 4: 'also', 5: 'existing' });
    expect(answer.counts).toEqual({ new: 0, returns: 1, also: 1, existing: 2, refused: 0 });
  });

  it('does not mind that the days of the file have passed for what they have', async () => {
    const ana = await person('ana@example.test');
    const past = dayFromNow(-30);
    const dueAt = new Date(endOfDay(past));
    await give(ana, await seedCourse(w.db, org, { title: 'Fire' }), { dueAt });
    await give(ana, await seedCourse(w.db, org, { title: 'Water' }));

    const answer = await check(
      csv(`ana@example.test,Fire,${past},`, `ana@example.test,Water,${past},`),
    );

    expect(said(answer)).toEqual({ 2: 'existing', 3: 'existing' });
    expect(answer.rows.map(({ notes }) => notes)).toEqual([[], ['keeps_days']]);
    expect(answer.daysNotUsed).toBe(1);
  });

  it('keeps an end that a course of a group has, and holds the due date against it', async () => {
    const ana = await person('ana@example.test');
    const endsAt = new Date(endOfDay(dayFromNow(10)));
    for (const title of ['A', 'B']) {
      await give(ana, await seedCourse(w.db, org, { title }), { byHand: false, endsAt });
    }
    const answer = await check(
      csv(`ana@example.test,A,,${dayFromNow(20)}`, `ana@example.test,B,${dayFromNow(11)},`),
    );
    expect(said(answer)).toEqual({ 2: 'also', 3: 'due_after_end' });
    expect(answer.rows.at(-1)).toMatchObject({ ends: null, notes: ['keeps_end'] });
    // The file has no end for it, so the page has to say which one is meant.
    expect(answer.rows[0]).toMatchObject({
      line: 3,
      ends: null,
      endsNow: dayFromNow(10),
      notes: [],
    });
    expect(answer.rows[1]).not.toHaveProperty('endsNow');
    expect(answer.daysNotUsed).toBe(1);
  });

  it('says when the end that is in the way of a due date has passed', async () => {
    const ana = await person('ana@example.test');
    const ended = dayFromNow(-5);
    const fire = await seedCourse(w.db, org, { title: 'Fire' });
    await give(ana, fire, { byHand: false, endsAt: new Date(endOfDay(ended)) });

    const { rows } = await check(csv(`ana@example.test,Fire,${dayFromNow(5)},`));

    expect(rows).toMatchObject([
      { reason: 'due_after_end', endsNow: ended, notes: ['access_ended'] },
    ]);
  });

  it('has what it assigns in the order of the file, whichever way they have it now', async () => {
    const ana = await person('ana@example.test');
    await person('ben@example.test');
    const fire = await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title: 'Water' });
    await give(ana, fire, { byHand: false });
    const file = csv('ben@example.test,Fire', 'ana@example.test,Fire', 'ben@example.test,Water');
    const { rows } = await check(file);
    expect(rows.map(({ line, outcome }) => [line, outcome])).toEqual([
      [2, 'new'],
      [3, 'also'],
      [4, 'new'],
    ]);
  });

  it('says what is good to know', async () => {
    await person('new@example.test', 'invited');
    const ana = await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Draft', published: false });
    const fire = await seedCourse(w.db, org, { title: 'Fire' });
    await give(ana, fire, { endsAt: new Date(Date.now() - DAY_MS) });

    const { rows } = await check(csv('new@example.test,Draft', 'ana@example.test,Fire'));

    expect(rows).toMatchObject([
      { line: 2, outcome: 'new', notes: ['not_published', 'not_signed_in'] },
      { line: 3, outcome: 'existing', notes: ['access_ended'] },
    ]);
  });

  it('finds a person by the user name of the directory, and a course by its address', async () => {
    await seedPerson(w.db, org, { email: 'ana@example.test', scimUserName: 'E-1042' });
    const id = await seedCourse(w.db, org, { title: 'Fire' });
    const { rows } = await check(csv(`e-1042,https://learn.example.org/admin/courses/${id}`));
    expect(rows).toMatchObject([
      {
        outcome: 'new',
        typed: { email: 'e-1042' },
        person: { email: 'ana@example.test' },
        courseTitle: 'Fire',
      },
    ]);
  });

  it('knows a double that is written in another way', async () => {
    await seedPerson(w.db, org, { email: 'ana@example.test', scimUserName: 'E-1042' });
    const id = await seedCourse(w.db, org, { title: 'Fire' });
    const page = `https://learn.example.org/admin/courses/${id}`;
    const answer = await check(
      csv('ana@example.test,Fire', 'E-1042,Fire', `ana@example.test,${page}`, `E-1042,${id}`),
    );
    expect(said(answer)).toEqual({ 2: 'new', 3: 'duplicate', 4: 'duplicate', 5: 'duplicate' });
    expect(answer.rows.map(({ otherLine }) => otherLine)).toEqual([2, 2, 2, undefined]);
  });

  it('does not take half a title for another course when a comma has no quotes', async () => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title: 'Fire, part 2' });
    const file = [
      'email,course,notes',
      'ana@example.test,Fire, part 2',
      'ana@example.test,"Fire, part 2",x',
      'ana@example.test,Fire,first',
    ];
    expect(said(await check(file.join('\n')))).toEqual({ 2: 'extra_cells', 3: 'new', 4: 'new' });
  });

  it.each([
    ['no space after the comma', 'Fire,part 2', ['email,course,notes', 'Fire,part 2']],
    ['a space the title lacks', 'Fire,part 2', ['email,course,notes', 'Fire, part 2']],
    ['two commas', 'Fire, water, air', ['email,course,name,team', 'Fire, water, air,,']],
    ['more after the title', 'Fire, water, air', ['email,course,a,b,c', 'Fire, water, air,x']],
    ['semicolons', 'Fire; part 2', ['email;course;notes', 'Fire; part 2']],
  ])('knows a title in pieces: %s', async (_what, title, [head, rest]) => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title });
    const separator = head.includes(';') ? ';' : ',';
    const answer = await check(`${head}\nana@example.test${separator}${rest}`);
    expect(said(answer)).toEqual({ 2: 'extra_cells' });
  });

  it('takes the course when what follows it makes no title, or nothing follows', async () => {
    await person('ana@example.test');
    for (const title of ['Fire', 'Fire,', 'Fire, water, air']) {
      await seedCourse(w.db, org, { title });
    }
    const line = 'ana@example.test,Fire';
    for (const rest of ['water,', ',water', ',']) {
      expect(said(await check(`email,course,a,b\n${line},${rest}`))).toEqual({ 2: 'new' });
    }
  });

  it('does not stand still at a line of nothing but commas', async () => {
    const started = performance.now();
    const answer = await check(`email,course\na@example.test,Fire${',x'.repeat(1_000_000)}`);
    expect(said(answer)).toEqual({ 2: 'extra_cells' });
    expect(performance.now() - started).toBeLessThan(10_000);
  });

  it('says that a date it cannot read is not used, for what they have', async () => {
    const ana = await person('ana@example.test');
    for (const title of ['A', 'B', 'C', 'D']) {
      await give(ana, await seedCourse(w.db, org, { title }));
    }
    const { rows } = await check(
      csv(
        'ana@example.test,A,soon,',
        'ana@example.test,B,3/4/2999,',
        'ana@example.test,C,,soon',
        'ana@example.test,D',
      ),
    );
    expect(rows.map(({ outcome }) => outcome)).toEqual(Array(4).fill('existing'));
    expect(rows.map(({ notes }) => notes)).toEqual([
      ['keeps_days'],
      ['keeps_days'],
      ['keeps_days'],
      [],
    ]);
  });

  it('says which day counts when a group makes the course due earlier', async () => {
    const [ana, ben] = [await person('ana@example.test'), await person('ben@example.test')];
    const [fire, water] = [
      await seedCourse(w.db, org, { title: 'Fire' }),
      await seedCourse(w.db, org, { title: 'Water' }),
    ];
    const [group] = await w.db
      .insert(schema.groups)
      .values({ organisationId: org, name: 'Night shift' })
      .returning();
    await w.db
      .insert(schema.groupMembers)
      .values([ana, ben].map((userId) => ({ organisationId: org, groupId: group.id, userId })));
    const byGroup = { organisationId: org, kind: 'group', groupId: group.id } as const;
    const early = dayFromNow(10);
    await w.db.insert(schema.enrolmentRules).values([
      { ...byGroup, courseId: fire, dueAt: new Date(endOfDay(early)) },
      { ...byGroup, courseId: water },
    ]);
    const [later, sooner] = [dayFromNow(20), dayFromNow(5)];

    const { rows, daysNotUsed } = await check(
      csv(
        `ana@example.test,Fire,${later},`,
        `ben@example.test,Fire,${sooner},`,
        `ana@example.test,Water,${later},`,
        'ben@example.test,Water',
      ),
    );

    expect(rows.map(({ outcome }) => outcome)).toEqual(Array(4).fill('also'));
    expect(daysNotUsed).toBe(1);
    expect(rows.map(({ due, earlierDue }) => [due, earlierDue])).toEqual([
      [later, early],
      [sooner, null],
      [later, null],
      [null, null],
    ]);
  });

  it('says which day counts when a learning path makes the course due earlier', async () => {
    const ana = await person('ana@example.test');
    await person('ben@example.test');
    const fire = await seedCourse(w.db, org, { title: 'Fire' });
    const [early, middle, later] = [dayFromNow(10), dayFromNow(15), dayFromNow(20)];
    const ofOrg = { organisationId: org };
    const [path] = await w.db
      .insert(schema.learningPaths)
      .values({ ...ofOrg, title: 'First week' })
      .returning();
    await w.db
      .insert(schema.learningPathCourses)
      .values({ ...ofOrg, pathId: path.id, courseId: fire, position: 0 });
    await w.db.insert(schema.learningPathAssignments).values({
      ...{ ...ofOrg, pathId: path.id, kind: 'person', userId: ana },
      dueAt: new Date(endOfDay(early)),
    });
    await w.db.insert(schema.enrolmentRules).values({
      ...{ ...ofOrg, courseId: fire, kind: 'organisation' },
      dueAt: new Date(endOfDay(middle)),
    });

    const { rows } = await check(
      csv(`ana@example.test,Fire,${later},`, `ben@example.test,Fire,${later},`),
    );

    expect(rows.map(({ outcome, due, earlierDue }) => [outcome, due, earlierDue])).toEqual([
      ['also', later, early],
      ['also', later, middle],
    ]);
  });

  it('says that somebody had completed what they get back', async () => {
    const [ana, ben] = [await person('ana@example.test'), await person('ben@example.test')];
    const fire = await seedCourse(w.db, org, { title: 'Fire' });
    const removedAt = new Date();
    await give(ana, fire, { removedAt, completedAt: new Date(Date.now() - DAY_MS) });
    await give(ben, fire, { removedAt });
    const { rows } = await check(csv('ana@example.test,Fire', 'ben@example.test,Fire'));
    expect(rows.map(({ outcome, notes }) => [outcome, notes])).toEqual([
      ['returns', ['completed']],
      ['returns', []],
    ]);
  });

  it('does not learn how dates are written from a line with cells out of place', async () => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title: 'Water, part 2' });
    const unclear = 'ana@example.test,Fire,3/4/2090,';
    expect(
      said(
        await check(
          csv(
            unclear,
            'ana@example.test,Smoke, first aid,14/1/2090,',
            'ana@example.test,Water, part 2,14/1/2090',
          ),
        ),
      ),
    ).toEqual({ 2: 'unclear_date', 3: 'unknown_course', 4: 'extra_cells' });
    // One whose cells are in their places does tell, also when it is refused.
    const told = csv(unclear, 'nobody@example.test,Fire,14/1/2090,');
    expect(said(await check(told))).toEqual({ 2: 'new', 3: 'unknown_person' });
  });

  it('lets quotes tell a course and its notes from a title with a comma', async () => {
    await person('ana@example.test');
    await person('ben@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    await seedCourse(w.db, org, { title: 'Fire, part 2' });
    const file = [
      'email,course,notes',
      'ana@example.test,"Fire","part 2"',
      'ben@example.test,Fire,part 2',
    ].join('\n');
    expect(said(await check(file))).toEqual({ 2: 'new', 3: 'extra_cells' });
  });

  it('counts the first good line, not one that is refused', async () => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    const line = 'ana@example.test,Fire';
    expect(said(await check(csv(`${line},soon,`, line, line)))).toEqual({
      2: 'bad_due',
      3: 'new',
      4: 'duplicate',
    });
  });

  it('knows nobody and nothing of another company', async () => {
    await seedPerson(w.db, w.otherOrg, { email: 'theirs@example.test' });
    const theirs = await seedCourse(w.db, w.otherOrg, { title: 'Theirs' });
    await seedCourse(w.db, w.otherOrg, { title: 'Fire' });
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    const answer = await check(
      csv('theirs@example.test,Fire', 'ana@example.test,Theirs', `ana@example.test,${theirs}`),
    );
    expect(said(answer)).toEqual({ 2: 'unknown_person', 3: 'unknown_course', 4: 'unknown_course' });
  });

  it('writes nothing', async () => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    const audit = await w.db.$count(schema.auditEvents);
    await check(csv('ana@example.test,Fire'));
    expect(await w.db.$count(enrolments, eq(enrolments.organisationId, org))).toBe(0);
    expect(await w.db.$count(schema.auditEvents)).toBe(audit);
  });

  it('says whether learners are emailed', async () => {
    await person('ana@example.test');
    await seedCourse(w.db, org, { title: 'Fire' });
    expect((await check(csv('ana@example.test,Fire'))).courseEmails).toBe(false);
    await w.db.insert(schema.courseEmailSettings).values({ organisationId: org });
    expect((await check(csv('ana@example.test,Fire'))).courseEmails).toBe(true);
  });

  it('always shows what is refused or given back, and counts what it leaves out', async () => {
    const ana = await person('ana@example.test');
    const many = ASSIGN_FILE_LIMITS.rowsShown + 5;
    await w.db
      .insert(courses)
      .values(
        Array.from({ length: many }, (_, at) => ({ organisationId: org, title: `Many ${at}` })),
      );
    await give(ana, await seedCourse(w.db, org, { title: 'Had' }), { removedAt: new Date() });
    const answer = await check(
      csv(
        ...Array.from({ length: many }, (_, at) => `ana@example.test,Many ${at}`),
        'ana@example.test,Had',
        'ana@example.test,Nothing',
      ),
    );
    expect(answer.rows).toHaveLength(ASSIGN_FILE_LIMITS.rowsShown);
    expect(answer.rows.slice(0, 2).map(({ outcome }) => outcome)).toEqual(['refused', 'returns']);
    expect(answer.rowsLeftOut).toBe(7);
  });

  it('always shows a line with a day that is not used, in the order of the file', async () => {
    const ana = await person('ana@example.test');
    const many = ASSIGN_FILE_LIMITS.rowsShown + 5;
    await w.db
      .insert(courses)
      .values(
        Array.from({ length: many }, (_, at) => ({ organisationId: org, title: `Many ${at}` })),
      );
    const endsAt = new Date(endOfDay(dayFromNow(10)));
    await give(ana, await seedCourse(w.db, org, { title: 'Theirs' }));
    await give(ana, await seedCourse(w.db, org, { title: 'By rule' }), { byHand: false, endsAt });
    const lines = Array.from({ length: many }, (_, at) => `ana@example.test,Many ${at}`);
    const day = dayFromNow(20);
    const answer = await check(
      csv(...lines, `ana@example.test,Theirs,${day},`, `ana@example.test,By rule,,${day}`),
    );
    expect(answer.daysNotUsed).toBe(2);
    expect(answer.rows).toHaveLength(ASSIGN_FILE_LIMITS.rowsShown);
    expect(answer.rowsLeftOut).toBe(7);
    expect(answer.rows.slice(-3)).toMatchObject([
      { outcome: 'new', courseTitle: `Many ${ASSIGN_FILE_LIMITS.rowsShown - 3}` },
      { outcome: 'also', courseTitle: 'By rule', notes: ['keeps_end'] },
      { outcome: 'existing', courseTitle: 'Theirs', notes: ['keeps_days'] },
    ]);
  });

  it('says on which line a quote is opened and never closed', async () => {
    const res = await send(csv('ana@example.test,Fire', 'ben@example.test,"Fire'));
    expect(res.status).toBe(400);
    expect(ErrorBody.parse(res.body).error.details).toMatchObject([
      { path: 'file.quotes', line: 3 },
    ]);
  });

  it('refuses a file that is too large, and logs nothing of what is in one', async () => {
    const res = await send(Buffer.alloc(ASSIGN_FILE_LIMITS.bytes + 1, 'a'));
    expect(res.status).toBe(413);
    expect(ErrorBody.parse(res.body).error.message).toContain(String(ASSIGN_FILE_LIMITS.bytes));
    await check(csv('secret-person@example.test,Secret course'));
    expect(JSON.stringify(w.logLines())).not.toMatch(/secret/i);
  });
});
