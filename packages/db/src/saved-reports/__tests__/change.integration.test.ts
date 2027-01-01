import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedGroup } from '../../__tests__/groups.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import * as schema from '../../schema.js';
import { changeSavedReport, choiceMissing, deleteSavedReport } from '../change.js';
import { findSavedReport, listSavedReports } from '../read.js';
import { type ReportReader, type ReportSettings, type SavedReportRow } from '../types.js';
import { ask, LIMITS, made, readerOf, report } from './seeds.js';

const refused = (reason: string) => ({ ok: false, refused: reason });

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
/** Manages Sales and nothing else. */
let manager: PeopleActor;
let sales: string;
let support: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  sales = await seedUnit(t.db, org, { name: 'Sales' });
  support = await seedUnit(t.db, org, { name: 'Support' });
  const userId = await seedPerson(t.db, org, { displayName: 'Mo', status: 'active' });
  const role = { organisationId: org, userId, role: 'manager', orgUnitId: sales };
  await t.db.insert(schema.roleAssignments).values(role);
  manager = { ...admin, id: userId };
});

const readerFor = ({ id: userId }: PeopleActor): ReportReader =>
  userId === manager.id
    ? { userId, scope: { organisationId: org, units: [sales] }, groups: false, manages: false }
    : { userId, scope: { organisationId: org, units: 'all' }, groups: true, manages: true };
const find = (who: PeopleActor, id: string) => findSavedReport(t.db, readerFor(who), id);
const namesFor = async (who: PeopleActor) =>
  (await listSavedReports(t.db, readerFor(who))).map(({ name }) => name);
const change = (who: PeopleActor, seen: SavedReportRow, more: Partial<ReportSettings>) => {
  const { id, revision } = seen;
  return changeSavedReport(t.db, who, readerOf, { ...report(more), id, revision, limits: LIMITS });
};
const remove = (who: PeopleActor, { id, revision }: SavedReportRow) =>
  deleteSavedReport(t.db, who, readerOf, { id, revision });

describe('saving a report', () => {
  it('keeps what was chosen, with the names of it', async () => {
    const courseId = await seedCourse(t.db, org, { title: 'Fire safety' });
    const kept = await made(t.db, admin, { unitId: sales, courseId });
    expect(kept).toMatchObject({
      ...{ ...report(), unitId: sales, unitName: 'Sales', courseId, courseTitle: 'Fire safety' },
      ...{ groupName: null, mine: true, canDelete: true, ownerName: null, revision: 0 },
    });
    expect(await find(admin, kept.id)).toEqual(kept);
  });

  it('makes one for one key, and refuses the same key for another', async () => {
    const key = crypto.randomUUID();
    const first = await ask(t.db, admin, {}, key);
    expect(await ask(t.db, admin, {}, key.toUpperCase())).toEqual(first);
    expect(await ask(t.db, admin, { name: 'Other' }, key)).toEqual(refused('made_otherwise'));
    expect(await namesFor(admin)).toEqual(['Who is late']);
  });

  it('is refused for a team, group or course the person may not see', async () => {
    const courseId = await seedCourse(t.db, org);
    const groupId = await seedGroup(t.db, org);
    for (const more of [{ unitId: support }, { groupId }, { courseId }]) {
      expect(await ask(t.db, manager, more)).toEqual(refused('no_such_choice'));
      expect((await ask(t.db, admin, more)).ok).toBe(true);
    }
    expect((await ask(t.db, manager, { unitId: sales })).ok).toBe(true);
    const theirs = await seedUnit(t.db, await seedOrganisation(t.db));
    await t.db.delete(schema.savedReports);
    expect(await ask(t.db, admin, { unitId: theirs })).toEqual(refused('no_such_choice'));
    expect(await namesFor(admin)).toEqual([]);
  });

  it('is refused for who lost the role, or was deactivated, since they opened the page', async () => {
    await t.db.delete(schema.roleAssignments).where(eq(schema.roleAssignments.userId, manager.id));
    expect(await ask(t.db, manager)).toEqual(refused('not_allowed'));
    await t.db
      .update(schema.users)
      .set({ status: 'deactivated', deactivatedAt: new Date() })
      .where(eq(schema.users.id, admin.id));
    expect(await ask(t.db, admin)).toEqual(refused('not_allowed'));
  });

  it('is refused over the limits of a person and of the company', async () => {
    await made(t.db, admin, { shared: true });
    await made(t.db, admin, { shared: true });
    expect(await ask(t.db, manager, { shared: true })).toEqual(refused('too_many_shared'));
    const own = await made(t.db, manager);
    expect(await change(manager, own, { shared: true })).toEqual(refused('too_many_shared'));
    await made(t.db, admin);
    expect(await ask(t.db, admin)).toEqual(refused('too_many'));
  });
});

describe('who can open a report', () => {
  it('is its owner, and with a shared one whoever may see its team or group', async () => {
    await made(t.db, admin, { name: 'a mine' });
    await made(t.db, admin, { name: 'b everyone', shared: true });
    await made(t.db, admin, { name: 'c other team', shared: true, unitId: support });
    expect(await namesFor(admin)).toEqual(['a mine', 'b everyone', 'c other team']);
    expect(await namesFor(manager)).toEqual(['b everyone']);
    await t.db.delete(schema.savedReports);
    await made(t.db, admin, { name: 'group', shared: true, groupId: await seedGroup(t.db, org) });
    await made(t.db, admin, { name: 'their team', shared: true, unitId: sales });
    expect(await namesFor(manager)).toEqual(['their team']);
  });

  it('is nobody of another company', async () => {
    const { id } = await made(t.db, admin, { shared: true });
    const other = { ...readerFor(admin), scope: { organisationId: await seedOrganisation(t.db) } };
    const stranger: ReportReader = { ...other, scope: { ...other.scope, units: 'all' } };
    expect(await findSavedReport(t.db, stranger, id)).toBeUndefined();
  });

  it('sees whose it is only with everyone in view', async () => {
    const theirs = await made(t.db, manager, { shared: true });
    expect(await find(admin, theirs.id)).toMatchObject({ mine: false, ownerName: 'Mo' });
    const { id } = await made(t.db, admin, { shared: true });
    expect(await find(manager, id)).toMatchObject({ ownerName: null, canDelete: false });
  });

  it('a report whose team is gone stays, and is about nobody', async () => {
    const { id } = await made(t.db, admin, { unitId: support });
    await t.db
      .delete(schema.orgUnits)
      .where(and(eq(schema.orgUnits.id, support), eq(schema.orgUnits.organisationId, org)));
    const left = await find(admin, id);
    expect(left).toMatchObject({ unitId: support, unitName: null });
    expect(choiceMissing(left!)).toBe(true);
    expect(await change(admin, left!, { unitId: support, name: 'New' })).toEqual(
      refused('no_such_choice'),
    );
    expect((await find(admin, id))?.name).toBe('Who is late');
  });
});

describe('changing and deleting', () => {
  it('is for the owner, one change at a time', async () => {
    const first = await made(t.db, manager, { shared: true });
    expect(await change(admin, first, { name: 'Mine now' })).toEqual(refused('not_yours'));
    const next = await change(manager, first, { name: 'Overdue', unitId: sales });
    expect(next).toMatchObject({ ok: true, report: { name: 'Overdue', revision: 1 } });
    expect(await change(manager, first, { name: 'Too late' })).toEqual(refused('changed'));
    const said = (await auditAbout(t.db, first.id)).map(({ action, details }) => [action, details]);
    expect(said).toEqual([
      ['saved_report.created', {}],
      ['saved_report.changed', { changed: ['name', 'unitId', 'shared'] }],
    ]);
  });

  it('writes nothing when nothing is different', async () => {
    const first = await made(t.db, admin);
    expect(await change(admin, first, {})).toEqual({ ok: true, report: first });
    expect(await auditAbout(t.db, first.id)).toHaveLength(1);
  });

  it('a shared one goes away by its owner or by who manages the company', async () => {
    const theirs = await made(t.db, manager, { shared: true });
    const hidden = await made(t.db, manager);
    const own = await made(t.db, admin, { shared: true });
    expect(await remove(manager, own)).toEqual(refused('not_yours'));
    expect(await remove(admin, hidden)).toEqual(refused('not_found'));
    expect(await remove(admin, { ...theirs, revision: 4 })).toEqual(refused('changed'));
    expect(await remove(admin, theirs)).toEqual({ ok: true });
    expect(await remove(admin, theirs)).toEqual(refused('not_found'));
    expect(await remove(manager, hidden)).toEqual({ ok: true });
  });
});
