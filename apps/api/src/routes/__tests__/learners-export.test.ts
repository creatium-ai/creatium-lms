import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseProgress,
  ErrorBody,
  LearnerFileField,
  LEARNERS_FILE_ROWS,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { seedCourse, seedPerson } from '@open-lms/db/testing';
import {
  openWorld,
  place,
  seedTree,
  type Caller,
  type Tree,
  type World,
} from '../../__tests__/org-tree-world.js';

const HEADER =
  '\ufeff"Name","Team","Status","Enrolled (UTC)","Due (UTC)","Late","Finished (UTC)","Score","Completed by hand"';
const PAST = new Date('2026-01-10T00:00:00Z');
const FAR = new Date('2099-01-10T00:00:00Z');
const JOINED = new Date('2025-12-01T09:30:00Z');

let w: World;
let tree: Tree;
/** Holds manager over Sales, which has Leeds and Sales South below it, and not Support. */
let manager: Caller;
let admin: Caller;
let course: string;
let big: string;

interface Enrolled {
  due?: Date;
  done?: Date;
  removed?: boolean;
  units?: string[];
}
let people = 0;
async function learner(
  displayName: string | null,
  { units = [], ...is }: Enrolled = {},
  courseId = course,
) {
  people += 1;
  const email = displayName === null ? 'nobody-yet@example.test' : `p${people}@example.test`;
  const userId = await seedPerson(w.db, tree.org, { displayName, email, status: 'active' });
  for (const unit of units) {
    await place(w.db, tree.org, unit, userId);
  }
  const [row] = await w.db
    .insert(schema.enrolments)
    .values({
      organisationId: tree.org,
      userId,
      courseId,
      // The list has the oldest first.
      createdAt: new Date(JOINED.getTime() + people),
      dueAt: is.due,
      completedAt: is.done,
      removedAt: is.removed ? PAST : null,
    })
    .returning({ id: schema.enrolments.id });
  return row.id;
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  admin = await w.signedIn(tree.org, 'admin');
  course = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  big = await seedCourse(w.db, tree.org, { title: 'Everyone has it' });
  await learner('Ada', { due: PAST, units: [tree.leeds, tree.support] });
  await learner('Bo', { due: FAR, done: PAST, units: [tree.leeds, tree.south] });
  await learner('=HYPERLINK("http://x")', { due: PAST, units: [tree.support] });
  await learner('+Cy', { removed: true, units: [tree.south] });
  await learner('@Dee');
  await learner(null);
});
afterAll(() => w.close());

const pathOf = (id: string) => `/progress/courses/${id}/learners/export`;
const take = (query: Record<string, string> = {}, caller = admin, id = course) =>
  w.as(caller).get(pathOf(id)).query(query);
const linesOf = (text: string): string[] => text.trimEnd().split('\r\n');
const namesIn = (text: string): string[] =>
  linesOf(text)
    .slice(1)
    .map((line) => line.split('","')[0].slice(1));
const records = () =>
  w.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, 'course.learners_exported'))
    .orderBy(schema.auditEvents.createdAt);

describe('the learners of a course as a CSV file', () => {
  it('says of each person what the list does, with their teams', async () => {
    const res = await take({ status: 'all' });
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename=learners.csv',
      'cache-control': 'no-store',
    });
    expect(linesOf(res.text).slice(0, 3)).toEqual([
      HEADER,
      '"Ada","Leeds; Support","Not started","2025-12-01","2026-01-10","Yes","","","No"',
      '"Bo","Leeds; Sales South","Finished","2025-12-01","2099-01-10","No","2026-01-10","","No"',
    ]);
  });

  it('opens a name as text that a spreadsheet would run as a formula', async () => {
    const names = namesIn((await take({ status: 'all' })).text);
    expect(names).toEqual(expect.arrayContaining([`'=HYPERLINK(""http://x"")`, "'+Cy", "'@Dee"]));
  });

  it('has an email only in place of a name that is not known', async () => {
    const { text } = await take({ status: 'all' });
    expect(text.match(/\S+@example\.test/g)).toEqual(['"nobody-yet@example.test']);
  });

  it('leaves out who was removed, unless everyone is asked for', async () => {
    expect(namesIn((await take({ status: 'all' })).text)).toContain("'+Cy");
    for (const status of ['finished', 'late', 'not_finished']) {
      expect(namesIn((await take({ status })).text)).not.toContain("'+Cy");
    }
    const whole = linesOf((await take({ status: 'all' })).text);
    expect(whole.find((line) => line.startsWith(`"'+Cy"`))).toContain('"Removed"');
  });

  it.each(['all', 'finished', 'late', 'not_finished'])(
    'has the people of the list for "%s", in its order',
    async (status) => {
      const list = await w.as(admin).get(`/progress/courses/${course}/learners`).query({ status });
      const { items } = CourseProgress.parse(list.body);
      const lines = linesOf((await take({ status })).text).slice(1);
      expect(lines).toHaveLength(items.length);
      expect(lines.map((line) => line.includes(',"Yes",'))).toEqual(
        items.map(({ overdue }) => overdue),
      );
    },
  );

  it('takes the filter of the list but no page of it, and no filter it does not know', async () => {
    const invalid: Record<string, string>[] = [
      { limit: '5' },
      { cursor: 'x' },
      { status: 'overdue' },
      { fields: 'name,name' },
      { fields: 'name,unknown' },
    ];
    for (const query of invalid) {
      const res = await take(query);
      expect([res.status, ErrorBody.parse(res.body).error.code]).toEqual([
        400,
        'validation_failed',
      ]);
    }
  });
});

describe('people whose account is deactivated', () => {
  it('are in the file, marked, so that nobody writes to them by mistake', async () => {
    const left = await seedCourse(w.db, tree.org);
    const enrolled = async (displayName: string, completedAt?: Date) => {
      const userId = await seedPerson(w.db, tree.org, {
        displayName,
        status: 'deactivated',
        deactivatedAt: PAST,
      });
      const values = { organisationId: tree.org, userId, courseId: left, createdAt: JOINED };
      await w.db.insert(schema.enrolments).values({ ...values, dueAt: PAST, completedAt });
    };
    await enrolled('Gone');
    await enrolled('Gone and done', PAST);
    const lines = linesOf((await take({ status: 'all' }, admin, left)).text).slice(1);
    expect(lines.sort()).toEqual([
      '"Gone and done","","Deactivated","2025-12-01","2026-01-10","No","2026-01-10","","No"',
      '"Gone","","Deactivated","2025-12-01","2026-01-10","No","","","No"',
    ]);
  });
});

describe('the file of a manager of some teams', () => {
  it('holds only people in those teams, and only the teams they manage', async () => {
    const { text } = await take({ status: 'all' }, manager);
    expect(linesOf(text).slice(1)).toEqual([
      '"Ada","Leeds","Not started","2025-12-01","2026-01-10","Yes","","","No"',
      '"Bo","Leeds; Sales South","Finished","2025-12-01","2099-01-10","No","2026-01-10","","No"',
      `"'+Cy","Sales South","Removed","2025-12-01","","No","","","No"`,
    ]);
    expect(text).not.toContain('Support');
  });

  it('exports every selected column for just the overdue learners a manager can see', async () => {
    const id = await seedCourse(w.db, tree.org);
    const enrolmentId = await learner('Mia', { due: PAST, units: [tree.leeds, tree.support] }, id);
    await learner('Outside', { due: PAST, units: [tree.support] }, id);
    await learner('Later', { due: FAR, units: [tree.leeds] }, id);
    await w.db.insert(schema.attempts).values({
      organisationId: tree.org,
      enrolmentId,
      timeSpentSeconds: 125,
      lastActivityAt: new Date('2026-03-02T09:10:11Z'),
    });

    const fields = LearnerFileField.options.join(',');
    const res = await take({ status: 'late', fields }, manager, id);
    expect(res.status).toBe(200);
    expect(linesOf(res.text)).toEqual([
      HEADER + ',"Time spent (seconds)","Last activity (UTC)"',
      '"Mia","Leeds","In progress","2025-12-01","2026-01-10","Yes","","","No","125","2026-03-02T09:10:11.000Z"',
    ]);
  });

  it('is not given for a course nobody there has, nor to someone without the permission', async () => {
    expect((await take({}, manager, big)).status).toBe(404);
    expect((await take({}, await w.signedIn(tree.org, 'author'))).status).toBe(403);
    expect((await take({}, await w.signedIn(tree.org))).status).toBe(403);
  });
});

describe('taking the file', () => {
  it('is in the audit log, with the course, the filter and how many, and no name', async () => {
    const before = (await records()).length;
    await take({ status: 'late' }, manager);
    const [record, ...others] = (await records()).slice(before);
    expect(others).toEqual([]);
    expect(record).toMatchObject({
      actorId: manager.id,
      targetType: 'course',
      targetId: course,
      details: { filter: 'late', rows: '1' },
    });
  });

  it('is not recorded when no file was given', async () => {
    const before = (await records()).length;
    await take({}, manager, big);
    await take({ status: 'overdue' });
    expect(await records()).toHaveLength(before);
  });
});

describe('a course with more people than one file holds', () => {
  it('gives the most it may, and one more is refused with nothing in the file', async () => {
    await w.db.execute(`
      with person as (
        insert into users (organisation_id, email, status)
        select '${tree.org}', 'many-' || n || '@example.test', 'active'
        from generate_series(1, ${LEARNERS_FILE_ROWS}) n returning id)
      insert into enrolments (organisation_id, user_id, course_id)
      select '${tree.org}', id, '${big}' from person`);
    const full = await take({}, admin, big);
    expect(full.status).toBe(200);
    expect(linesOf(full.text)).toHaveLength(LEARNERS_FILE_ROWS + 1);

    const taken = (await records()).length;
    const extra = await seedPerson(w.db, tree.org, { status: 'active' });
    await w.db
      .insert(schema.enrolments)
      .values({ organisationId: tree.org, userId: extra, courseId: big });
    const res = await take({}, admin, big);
    const { code, message } = ErrorBody.parse(res.body).error;
    expect([res.status, code]).toEqual([400, 'query_too_broad']);
    expect(message).toContain('10,000');
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(await records()).toHaveLength(taken);
  }, 120_000);
});
