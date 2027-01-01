import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ErrorBody, ReportRows, SavedReport, SavedReports } from '@open-lms/contracts';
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

const PAST = new Date('2026-01-10T00:00:00Z');
const REPORTS = '/saved-reports';
const MINE = `/me${REPORTS}`;
const LATE = {
  ...{ name: 'Who is late', status: 'late', shared: true },
  ...{ unitId: null, groupId: null, courseId: null },
  fields: ['name', 'team', 'course', 'overdue', 'dueAt'],
};

let w: World;
let tree: Tree;
let admin: Caller;
/** Manages Sales, which has Leeds below it, and not Support. */
let manager: Caller;
let fire: string;

async function late(displayName: string, unit: string): Promise<string> {
  const userId = await seedPerson(w.db, tree.org, { displayName, status: 'active' });
  await place(w.db, tree.org, unit, userId);
  const given = { organisationId: tree.org, userId, courseId: fire, dueAt: PAST };
  await w.db.insert(schema.enrolments).values(given);
  return userId;
}

beforeAll(async () => {
  w = await openWorld();
  tree = await seedTree(w.db);
  admin = await w.signedIn(tree.org, 'admin');
  manager = await w.signedIn(tree.org);
  await w.giveOver(tree.org, manager.id, tree.sales);
  fire = await seedCourse(w.db, tree.org, { title: 'Fire safety' });
  await late('Ada', tree.leeds);
  await late('=SUM(1)', tree.sales);
  await late('Bo', tree.support);
});
afterAll(() => w.close());
afterEach(() => {
  vi.unstubAllEnvs();
});

const save = async (who: Caller, more: object = {}) => {
  const body = { ...LATE, key: crypto.randomUUID(), ...more };
  return SavedReport.parse((await w.as(who).post(MINE).send(body).expect(201)).body);
};
const rows = async (who: Caller, id: string, query: object = {}) =>
  ReportRows.parse((await w.as(who).get(`${REPORTS}/${id}/rows`).query(query).expect(200)).body);
const file = async (who: Caller, id: string) =>
  (await w.as(who).get(`${REPORTS}/${id}/export`).expect(200)).text;
/** The lines of a file as a spreadsheet reads them. */
const linesOf = (csv: string): string[][] =>
  csv
    .trimEnd()
    .split('\r\n')
    .slice(1)
    .map((line) => line.slice(1, -1).split('","'));
const pathsOf = (body: unknown) =>
  (ErrorBody.parse(body).error.details ?? []).map(({ path }) => path);

describe('a saved report', () => {
  it('opens again with the same people on the screen and in the file, in the scope of a manager', async () => {
    const made = await save(manager);
    const { body } = await w.as(manager).get(`${REPORTS}/${made.id}`).expect(200);
    expect(body).toEqual(made);
    const screen = await rows(manager, made.id);
    expect(screen.fields).toEqual(LATE.fields);
    expect(screen.items.map(({ cells }) => cells)).toEqual([
      ['=SUM(1)', 'Sales', 'Fire safety', 'Yes', '2026-01-10'],
      ['Ada', 'Leeds', 'Fire safety', 'Yes', '2026-01-10'],
    ]);
    // A file says a formula as text. All else is the same.
    const inFile = linesOf(await file(manager, made.id));
    expect(inFile.map((line) => line.map((cell) => cell.replace(/^'=/, '=')))).toEqual(
      screen.items.map(({ cells }) => cells),
    );
  });

  it('shows each person only whom they may see, whoever made it', async () => {
    const made = await save(admin);
    const names = async (who: Caller) =>
      (await rows(who, made.id)).items.map(({ cells }) => cells[0]);
    expect(await names(admin)).toEqual(['=SUM(1)', 'Ada', 'Bo']);
    expect(await names(manager)).toEqual(['=SUM(1)', 'Ada']);
    expect(await file(manager, made.id)).not.toContain('Bo');
  });

  it('goes on page by page, and refuses a cursor whose line moved', async () => {
    const { id } = await save(admin);
    const first = await rows(admin, id, { limit: 1 });
    const second = await rows(admin, id, { limit: 1, cursor: first.nextCursor });
    expect([first, second].map(({ items }) => items[0].cells[0])).toEqual(['=SUM(1)', 'Ada']);
    await w.db
      .update(schema.users)
      .set({ displayName: 'Adele' })
      .where(eq(schema.users.displayName, 'Ada'));
    const gone = w.as(admin).get(`${REPORTS}/${id}/rows`).query({ cursor: second.nextCursor });
    expect(pathsOf((await gone.expect(400)).body)).toEqual(['query.cursor']);
  });

  it('is about nobody once its team is gone, never about everyone', async () => {
    const [unit] = await w.db
      .insert(schema.orgUnits)
      .values({ organisationId: tree.org, name: 'For a while', kind: 'team' })
      .returning();
    const { id } = await save(admin, { unitId: unit.id });
    await w.db.delete(schema.orgUnits).where(eq(schema.orgUnits.id, unit.id));
    expect((await rows(admin, id)).items).toEqual([]);
    expect(linesOf(await file(admin, id))).toEqual([]);
  });
});

describe('who may keep and open reports', () => {
  it('is nobody without progress to read', async () => {
    const { id } = await save(admin);
    for (const who of [await w.signedIn(tree.org), await w.signedIn(tree.org, 'author')]) {
      await w.as(who).get(REPORTS).expect(403);
      await w.as(who).get(`${REPORTS}/${id}/rows`).expect(403);
      await w.as(who).get(`${REPORTS}/${id}/export`).expect(403);
      await w
        .as(who)
        .post(MINE)
        .send({ ...LATE, key: id })
        .expect(403);
    }
  });

  it('lets an auditor open what is shared, and save nothing', async () => {
    const auditor = await w.signedIn(tree.org, 'auditor');
    const { id } = await save(admin);
    const list = SavedReports.parse((await w.as(auditor).get(REPORTS).expect(200)).body);
    expect(list.canCreate).toBe(false);
    expect(list.items.map((report) => report.id)).toContain(id);
    await w
      .as(auditor)
      .post(MINE)
      .send({ ...LATE, key: id })
      .expect(403);
    const own = SavedReports.parse((await w.as(manager).get(REPORTS).expect(200)).body);
    expect(own.canCreate).toBe(true);
  });

  it('hides a private one, and one about a team the reader may not see', async () => {
    const hidden = [
      await save(admin, { shared: false }),
      await save(admin, { unitId: tree.support }),
    ];
    for (const { id } of hidden) {
      for (const part of ['', '/rows', '/export']) {
        await w.as(manager).get(`${REPORTS}/${id}${part}`).expect(404);
      }
    }
  });
});

describe('a report by email', () => {
  const email = (who: Caller, id: string, every: string | null) =>
    w.as(who).put(`${MINE}/${id}/email`).send({ every });

  it('is asked for by each reader for themselves, and stopped', async () => {
    const { id } = await save(admin);
    expect((await email(manager, id, 'week').expect(200)).body.emailEvery).toBe('week');
    const everyOf = async (who: Caller) =>
      (await w.as(who).get(`${REPORTS}/${id}`).expect(200)).body.emailEvery;
    expect([await everyOf(manager), await everyOf(admin)]).toEqual(['week', null]);
    await email(manager, id, 'day').expect(400);
    await email(manager, id, null).expect(200);
    expect(await everyOf(manager)).toBeNull();
  });

  it('is not for a report the person cannot open, nor for an auditor', async () => {
    const { id } = await save(admin, { shared: false });
    await email(manager, id, 'week').expect(404);
    const auditor = await w.signedIn(tree.org, 'auditor');
    const shared = await save(admin);
    await email(auditor, shared.id, 'week').expect(403);
    const { body } = await w.as(auditor).get(`${REPORTS}/${shared.id}`).expect(200);
    expect(body).not.toHaveProperty('emailEvery');
  });
});

describe('saved reports follow the roles of this sign-in', () => {
  const ask = (who: Caller, id: string) => {
    const calls = w.as(who);
    return {
      add: () => calls.post(MINE).send({ ...LATE, key: crypto.randomUUID() }),
      change: () => calls.put(`${MINE}/${id}`).send({ ...LATE, name: 'Another', revision: 0 }),
      remove: () => calls.delete(`${MINE}/${id}`).query({ revision: 0 }),
      email: () => calls.put(`${MINE}/${id}/email`).send({ every: 'week' }),
      reads: ['', `/${id}`, `/${id}/rows`, `/${id}/export`].map((part) => `${REPORTS}${part}`),
    };
  };

  it('and do nothing for one that gives none', async () => {
    const { id } = await save(admin);
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    const asked = ask(admin, id);
    await asked.add().expect(403);
    await asked.change().expect(403);
    await asked.remove().expect(403);
    await asked.email().expect(403);
    for (const path of asked.reads) {
      await w.as(admin).get(path).expect(403);
    }
    vi.unstubAllEnvs();
    const { body } = await w.as(admin).get(`${REPORTS}/${id}`).expect(200);
    expect(body).toMatchObject({ name: LATE.name, revision: 0, emailEvery: null });
  });

  it('and reach one team when that is all it gives', async () => {
    const both = await w.signedIn(tree.org, 'admin');
    await w.giveOver(tree.org, both.id, tree.sales);
    const { id } = await save(admin);
    await w.as(both).get(`${REPORTS}/${id}`).expect(200);
    vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    await ask(both, id).remove().expect(403);
    const body = { ...LATE, unitId: tree.support, key: crypto.randomUUID() };
    await w.as(both).post(MINE).send(body).expect(409);
    const own = await save(both);
    const names = (await rows(both, own.id)).items.map(({ cells }) => cells[0]);
    expect(names).not.toContain('Bo');
    await w.as(both).put(`${MINE}/${own.id}/email`).send({ every: 'week' }).expect(200);
    const [kept] = await w.db
      .select({ codeRoles: schema.reportSchedules.codeRoles })
      .from(schema.reportSchedules)
      .where(eq(schema.reportSchedules.reportId, own.id));
    expect(kept).toEqual({ codeRoles: false });
  });
});

describe('a change of a report', () => {
  const put = (who: Caller, id: string, body: object) =>
    w
      .as(who)
      .put(`${MINE}/${id}`)
      .send({ ...LATE, ...body });

  it('is made by its owner, from what they saw', async () => {
    const { id } = await save(manager);
    const { body } = await put(manager, id, { name: 'Overdue', revision: 0 }).expect(200);
    expect(body).toMatchObject({ name: 'Overdue', revision: 1 });
    expect(pathsOf((await put(manager, id, { revision: 0 }).expect(409)).body)).toEqual([
      'body.revision',
    ]);
    await put(admin, id, { revision: 1 }).expect(403);
    const elsewhere = put(manager, id, { unitId: tree.support, revision: 1 });
    expect(pathsOf((await elsewhere.expect(409)).body)).toEqual(['choice']);
  });

  it('can take it away, and the log has the file that was taken', async () => {
    const { id } = await save(admin);
    await file(admin, id);
    await w.as(manager).delete(`${MINE}/${id}`).query({ revision: 0 }).expect(403);
    await w.as(admin).delete(`${MINE}/${id}`).query({ revision: 0 }).expect(204);
    await w.as(admin).get(`${REPORTS}/${id}`).expect(404);
    const said = await w.db
      .select({ action: schema.auditEvents.action, details: schema.auditEvents.details })
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.targetId, id));
    expect(said).toEqual(
      expect.arrayContaining([
        { action: 'saved_report.created', details: {} },
        { action: 'saved_report.exported', details: { lines: '3' } },
        { action: 'saved_report.deleted', details: {} },
      ]),
    );
  });
});
