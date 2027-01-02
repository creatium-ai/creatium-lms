import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditAbout, personRow, policy, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { users } from '../../schema.js';
import { updatePerson } from '../edit.js';
import { peopleAt } from '../import-here.js';
import { importPeople, type ImportedPerson } from '../import.js';
import { type PeopleActor } from '../types.js';
import { directManagerOf, isDirectManagerOf, workOf } from '../work-read.js';
import { type WorkGiven } from '../work-write.js';

const RULES = { people: policy('people'), roles: policy('roles') };
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let [ada, ben, cleo] = ['', '', ''];

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'admin');
  [ada, ben, cleo] = [
    await seedPerson(t.db, org),
    await seedPerson(t.db, org),
    await seedPerson(t.db, org),
  ];
});

const save = (id: string, given: WorkGiven & { displayName?: string; was?: WorkGiven }) =>
  updatePerson(t.db, admin, RULES.people, id, given);
const managedBy = (id: string, directManagerId: string | null) => save(id, { directManagerId });
const managerOf = async (id: string) => (await directManagerOf(t.db, org, id))?.id;
const isOver = (managerId: string, userId: string) =>
  isDirectManagerOf(t.db, org, { managerId, userId });

describe('the direct manager and the start date of a person', () => {
  it('are kept, changed one without the other, and taken away', async () => {
    await save(ada, { directManagerId: ben, startDate: '2026-12-28' });
    expect(await workOf(t.db, org, ada)).toMatchObject({
      directManager: { id: ben },
      startDate: '2026-12-28',
    });
    expect([await isOver(ben, ada), await isOver(ada, ben)]).toEqual([true, false]);
    await managedBy(ada, null);
    expect(await workOf(t.db, org, ada)).toEqual({ directManager: null, startDate: '2026-12-28' });
    await save(ada, { startDate: null });
    expect(await workOf(t.db, org, ada)).toEqual({ directManager: null, startDate: null });
  });

  it('are in the record by name only, without who or when', async () => {
    await save(ada, { directManagerId: ben, startDate: '2026-12-28' });
    await save(ada, { directManagerId: ben });
    const records = await auditAbout(t.db, ada);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({
      action: 'person.updated',
      details: { changed: ['directManager', 'startDate'] },
    });
    expect(JSON.stringify(records)).not.toContain(ben);
  });

  it('nobody is their own manager, and nothing else of that save is kept', async () => {
    const before = await personRow(t.db, ada);
    const outcome = await save(ada, { displayName: 'Somebody Else', directManagerId: ada });
    expect(outcome).toEqual({ ok: false, refused: 'manager_self' });
    expect((await personRow(t.db, ada)).displayName).toBe(before.displayName);
  });

  it('refuses a loop over others, and lets the chain be turned around in steps', async () => {
    await managedBy(ada, ben);
    await managedBy(ben, cleo);
    expect(await managedBy(cleo, ada)).toEqual({ ok: false, refused: 'manager_loop' });
    expect(await managerOf(cleo)).toBeUndefined();
    await managedBy(ben, null);
    expect(await managedBy(cleo, ada)).toMatchObject({ ok: true });
  });

  it('takes nobody of another company, and does not read theirs', async () => {
    const other = await seedOrganisation(t.db);
    const stranger = await seedPerson(t.db, other);
    expect(await managedBy(ada, stranger)).toEqual({ ok: false, refused: 'manager_gone' });
    await managedBy(ada, ben);
    expect(await workOf(t.db, other, ada)).toEqual({ directManager: null, startDate: null });
    expect(await isDirectManagerOf(t.db, other, { managerId: ben, userId: ada })).toBe(false);
  });

  it('keeps a manager who left, who can no longer be chosen nor counts as one', async () => {
    await managedBy(ada, ben);
    const left = { status: 'deactivated', deactivatedAt: new Date() } as const;
    await t.db.update(users).set(left).where(eq(users.id, ben));
    expect(await directManagerOf(t.db, org, ada)).toMatchObject({ id: ben, status: 'deactivated' });
    expect(await isOver(ben, ada)).toBe(false);
    expect(await save(ada, { directManagerId: ben, startDate: '2026-12-28' })).toMatchObject({
      ok: true,
    });
    expect(await managedBy(cleo, ben)).toEqual({ ok: false, refused: 'manager_gone' });
  });

  it('a manager who is deleted is nobody’s manager, and the start date stays', async () => {
    await save(ada, { directManagerId: ben, startDate: '2026-12-28' });
    await t.db.delete(users).where(eq(users.id, ben));
    expect(await workOf(t.db, org, ada)).toEqual({ directManager: null, startDate: '2026-12-28' });
  });

  it('is not written over what someone else gave since the page was opened', async () => {
    await save(ada, { directManagerId: ben, startDate: '2026-12-28' });
    const late = { directManagerId: cleo, was: { directManagerId: null } };
    expect(await save(ada, late)).toEqual({ ok: false, refused: 'manager_moved' });
    const day = { startDate: '2026-12-29', was: { startDate: null } };
    expect(await save(ada, day)).toEqual({ ok: false, refused: 'start_date_moved' });
    expect(await managerOf(ada)).toBe(ben);
  });
});

describe('a file', () => {
  const run = (people: ImportedPerson[]) =>
    importPeople(t.db, admin, RULES, { people, existing: 0 });
  const added = (email: string, work: ImportedPerson['work']): ImportedPerson => ({
    ...{ email, displayName: null },
    work,
  });

  const change = async (id: string, work: ImportedPerson['work']) => {
    const { email } = await personRow(t.db, id);
    const before = (await peopleAt(t.db, org, [email])).get(email);
    return importPeople(t.db, admin, RULES, {
      ...{ people: [], existing: 0 },
      changes: before ? [{ before, work }] : [],
    });
  };

  it('keeps the start date of who gets only a manager, and the other way around', async () => {
    await save(ada, { directManagerId: ben, startDate: '2026-12-28' });
    expect(await change(ada, { manager: { id: cleo } })).toMatchObject({ ok: true });
    expect(await workOf(t.db, org, ada)).toMatchObject({
      directManager: { id: cleo },
      startDate: '2026-12-28',
    });
    await change(ada, { startDate: '2027-01-04' });
    expect(await workOf(t.db, org, ada)).toMatchObject({
      directManager: { id: cleo },
      startDate: '2027-01-04',
    });
  });

  it('is refused when its managers would close a loop by now', async () => {
    await managedBy(ben, ada);
    expect(await change(ada, { manager: { id: ben } })).toEqual({
      ok: false,
      refused: 'changed_since',
    });
    expect(await managerOf(ada)).toBeUndefined();
  });

  it('gives a manager who stands further down', async () => {
    const [low, high] = ['low', 'high'].map(
      (name) => `${name}-${crypto.randomUUID()}@example.test`,
    );
    await run([
      added(low, { manager: { email: high }, startDate: '2026-12-28' }),
      added(high, { manager: { id: ada } }),
    ]);
    const here = await peopleAt(t.db, org, [low, high]);
    const idOf = (email: string) => here.get(email)?.id ?? '';
    expect(await workOf(t.db, org, idOf(low))).toMatchObject({
      directManager: { id: idOf(high) },
      startDate: '2026-12-28',
    });
    expect(await managerOf(idOf(high))).toBe(ada);
  });
});
