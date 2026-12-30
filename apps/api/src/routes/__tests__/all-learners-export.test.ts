import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, LEARNERS_FILE_ROWS } from '@open-lms/contracts';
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

const FILE = '/progress/learners/export';
const HEADER =
  '\ufeff"Name","Team","Course","Status","Enrolled (UTC)","Due (UTC)","Late","Finished (UTC)","Score","Completed by hand"';
const PAST = new Date('2026-01-10T00:00:00Z');
const FAR = new Date('2099-01-10T00:00:00Z');
const JOINED = new Date('2025-12-01T09:30:00Z');

let w: World;
let tree: Tree;
/** Holds manager over Sales, which has Leeds and Sales South below it, and not Support. */
let manager: Caller;
let admin: Caller;
let fire: string;
let formula: string;

interface Standing {
  due?: Date;
  done?: Date;
  removed?: boolean;
}

async function person(displayName: string | null, ...units: string[]): Promise<string> {
  const email = `${displayName === null ? 'nobody-yet' : crypto.randomUUID()}@example.test`;
  const userId = await seedPerson(w.db, tree.org, { displayName, email, status: 'active' });
  for (const unit of units) {
    await place(w.db, tree.org, unit, userId);
  }
  return userId;
}
const enrol = (userId: string, courseId: string, is: Standing = {}) =>
  w.db.insert(schema.enrolments).values({
    organisationId: tree.org,
    userId,
    courseId,
    createdAt: JOINED,
    dueAt: is.due,
    completedAt: is.done,
    removedAt: is.removed ? PAST : null,
  });

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  admin = await w.signedIn(tree.org, 'admin');
  fire = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  formula = await seedCourse(w.db, tree.org, { title: '@SUM(A1)' });
  const ada = await person('Ada', tree.leeds, tree.support);
  await enrol(ada, fire, { due: PAST });
  await enrol(ada, formula, { due: FAR, done: PAST });
  await enrol(await person('=HYPERLINK("http://x")', tree.support), fire, { due: PAST });
  await enrol(await person('+Cy', tree.south), fire, { removed: true });
  await enrol(await person(null), fire);
});
afterAll(() => w.close());

const take = (query: Record<string, string> = {}, caller = admin) =>
  w.as(caller).get(FILE).query(query);
const linesOf = (text: string): string[] => text.trimEnd().split('\r\n').slice(1);
const records = () =>
  w.db
    .select()
    .from(schema.auditEvents)
    .where(eq(schema.auditEvents.action, 'enrolment.exported'))
    .orderBy(schema.auditEvents.createdAt);

describe('the learners of every course as a CSV file', () => {
  it('has a line for each person and course, with the course beside the teams', async () => {
    const res = await take();
    expect(res.status).toBe(200);
    expect(res.headers).toMatchObject({
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': 'attachment; filename=learners.csv',
      'cache-control': 'no-store',
    });
    expect(res.text.split('\r\n')[0]).toBe(HEADER);
    expect(linesOf(res.text)).toHaveLength(5);
    expect(linesOf(res.text).filter((line) => line.startsWith('"Ada"'))).toEqual([
      `"Ada","Leeds; Support","'@SUM(A1)","Finished","2025-12-01","2099-01-10","No","2026-01-10","","No"`,
      '"Ada","Leeds; Support","Fire safety","Not started","2025-12-01","2026-01-10","Yes","","","No"',
    ]);
  });

  it('keeps names and course titles from running as a formula', async () => {
    const { text } = await take();
    for (const kept of [`"'=HYPERLINK(""http://x"")"`, `"'+Cy"`, `"'@SUM(A1)"`]) {
      expect(text).toContain(kept);
    }
  });

  it('has an email only in place of a name that is not known', async () => {
    expect((await take()).text.match(/\S+@example\.test/g)).toEqual(['"nobody-yet@example.test']);
  });

  it('has with "late" exactly the lines marked late, and the removed only with "all"', async () => {
    const all = linesOf((await take()).text);
    const late = linesOf((await take({ status: 'late' })).text);
    expect(late).toEqual(all.filter((line) => line.includes(',"Yes",')));
    expect(late).toHaveLength(2);
    expect(all.filter((line) => line.includes('"Removed"'))).toHaveLength(1);
    for (const status of ['finished', 'late', 'not_finished']) {
      expect((await take({ status })).text).not.toContain('"Removed"');
    }
  });

  it('takes no page, no filter it does not know and no team that is no id', async () => {
    const wrong: Record<string, string>[] = [
      { limit: '5' },
      { status: 'overdue' },
      { unit: 'Sales' },
    ];
    for (const query of wrong) {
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
    const userId = await person('Gone', tree.support);
    await enrol(userId, fire, { due: PAST });
    await enrol(userId, formula, { done: PAST });
    const { users } = schema;
    const left = { status: 'deactivated', deactivatedAt: PAST } as const;
    await w.db.update(users).set(left).where(eq(users.id, userId));
    const lines = linesOf((await take()).text).filter((line) => line.startsWith('"Gone"'));
    expect(lines).toEqual([
      `"Gone","Support","'@SUM(A1)","Deactivated","2025-12-01","","No","2026-01-10","","No"`,
      '"Gone","Support","Fire safety","Deactivated","2025-12-01","2026-01-10","No","","","No"',
    ]);
    await w.db.delete(users).where(eq(users.id, userId));
  });
});

describe('the file of one team', () => {
  const namesOf = async (unit: string, caller = admin) =>
    linesOf((await take({ unit }, caller)).text).map((line) => line.split('","')[0].slice(1));

  it('holds the people of the team and of the teams below it', async () => {
    expect(await namesOf(tree.sales)).toEqual(["'+Cy", 'Ada', 'Ada']);
    expect(await namesOf(tree.leeds, manager)).toEqual(['Ada', 'Ada']);
  });

  it('is not there for a team the reader does not manage, or that does not exist', async () => {
    const nowhere = '11111111-1111-4111-8111-111111111111';
    for (const unit of [tree.support, tree.head, nowhere]) {
      const res = await take({ unit }, manager);
      expect([res.status, ErrorBody.parse(res.body).error.code]).toEqual([404, 'not_found']);
    }
  });
});

describe('the file of a manager of some teams', () => {
  it('holds only people in those teams, and only the teams they manage', async () => {
    const { text } = await take({}, manager);
    expect(linesOf(text).map((line) => line.split(',').slice(0, 2).join())).toEqual([
      `"'+Cy","Sales South"`,
      '"Ada","Leeds"',
      '"Ada","Leeds"',
    ]);
    expect(text).not.toContain('Support');
  });

  it('is given to whoever may take the totals, who may see names too, and to nobody else', async () => {
    const callers = {
      admin,
      manager,
      auditor: await w.signedIn(tree.org, 'auditor'),
      author: await w.signedIn(tree.org, 'author'),
      learner: await w.signedIn(tree.org),
    };
    const answers: Record<string, number[]> = {};
    for (const [who, caller] of Object.entries(callers)) {
      const totals = await w.as(caller).get('/progress/summary');
      const names = await w.as(caller).get(`/progress/courses/${fire}/learners`);
      answers[who] = [totals.status, names.status, (await take({}, caller)).status];
    }
    expect(answers).toEqual({
      admin: [200, 200, 200],
      manager: [200, 200, 200],
      auditor: [200, 200, 200],
      author: [403, 403, 403],
      learner: [403, 403, 403],
    });
  });
});

describe('taking the file', () => {
  it('is in the audit log, with the filter, the team and how many lines, and no name', async () => {
    const before = (await records()).length;
    await take({ status: 'late', unit: tree.leeds }, manager);
    await take({ status: 'finished' }, manager);
    const [one, two, ...others] = (await records()).slice(before);
    expect(others).toEqual([]);
    const target = { actorId: manager.id, targetType: 'organisation', targetId: tree.org };
    expect(one).toMatchObject(target);
    expect(one.details).toEqual({ filter: 'late', lines: '1', unitId: tree.leeds });
    expect(two.details).toEqual({ filter: 'finished', lines: '1' });
  });

  it('is not recorded when no file was given', async () => {
    const before = (await records()).length;
    await take({ unit: tree.support }, manager);
    await take({ status: 'overdue' });
    expect(await records()).toHaveLength(before);
  });
});

describe('more lines than one file holds', () => {
  it('gives the most it may, and one more is refused with what helps and no file', async () => {
    await w.db.execute(`
      with person as (
        insert into users (organisation_id, email, status)
        select '${tree.org}', 'many-' || n || '@example.test', 'active'
        from generate_series(1, ${LEARNERS_FILE_ROWS / 2}) n returning id)
      insert into enrolments (organisation_id, user_id, course_id, completed_at)
      select '${tree.org}', person.id, course.id, now()
      from person cross join (values ('${fire}'::uuid), ('${formula}'::uuid)) course(id)`);
    // Ada finished one too.
    await w.db.delete(schema.enrolments).where(eq(schema.enrolments.dueAt, FAR));
    const full = await take({ status: 'finished' });
    expect(full.status).toBe(200);
    expect(linesOf(full.text)).toHaveLength(LEARNERS_FILE_ROWS);

    const taken = (await records()).length;
    const res = await take();
    const { code, message } = ErrorBody.parse(res.body).error;
    expect([res.status, code]).toEqual([400, 'query_too_broad']);
    expect(message).toBe(
      'One file holds up to 10,000 lines, one for each person and course. Choose a team, or only those who are late.',
    );
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(await records()).toHaveLength(taken);
    expect((await take({ status: 'late' })).status).toBe(200);
  }, 120_000);
});
