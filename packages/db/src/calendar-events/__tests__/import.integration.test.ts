import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedGroup } from '../../__tests__/groups.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { type PeopleActor } from '../../people/types.js';
import { courses } from '../../schema.js';
import { checkCalendarImport, importCalendarEvents } from '../import.js';
import { listCalendarEvents } from '../read.js';
import { type EventAudience, type ImportedEvent, type ImportedFile } from '../types.js';
import { at, LIMIT, madeEvent, newEvent, RIGHTS, save } from './seeds.js';

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

const EVERYONE: EventAudience = { kind: 'everyone' };
const refused = (reason: string) => ({ ok: false, refused: reason });

/** One event of a file. What it says is its title and its start, so those make its hash. */
function one(uid: string, more: Partial<ImportedEvent> = {}): ImportedEvent {
  const { audience: _audience, ...words } = newEvent();
  const event = { ...words, title: uid, uid, part: '', ...more };
  return { ...event, hash: `${event.title} ${event.startsAt.toISOString()}` };
}
const file = (...events: ImportedEvent[]): ImportedFile => ({
  events,
  whole: [...new Set(events.map(({ uid }) => uid))],
  isOver: () => false,
});
const check = (given: ImportedFile, limit = LIMIT, organisationId = org) =>
  checkCalendarImport(t.db, organisationId, given, limit);

async function keyOf(given: ImportedFile, limit = LIMIT, organisationId = org): Promise<string> {
  const outcome = await check(given, limit, organisationId);
  return outcome.ok ? outcome.plan.key : outcome.refused;
}
const sent = (
  given: ImportedFile,
  seen: string,
  audience: EventAudience | undefined = EVERYONE,
  actor = admin,
) => importCalendarEvents(t.db, actor, RIGHTS, { file: given, audience, seen, limit: LIMIT });
const bring = async (given: ImportedFile, audience = EVERYONE) =>
  sent(given, await keyOf(given), audience);
const list = (past = false, organisationId = org) =>
  listCalendarEvents(t.db, { organisationId, all: true }, { past, limit: 100 });
const titles = async () => (await list()).map(({ title }) => title);
const counts = (more: object) => ({
  ok: true,
  plan: { counts: { new: 0, changed: 0, gone: 0, same: 0, following: 0, hidden: 0, ...more } },
});

describe('a file', () => {
  it('is only looked at by a check', async () => {
    expect(await check(file(one('a')))).toMatchObject(counts({ new: 1 }));
    expect(await list()).toEqual([]);
  });

  it('brings its events once, for those they were chosen for', async () => {
    const group = await seedGroup(t.db, org, { name: 'Drivers' });
    const audience: EventAudience = { kind: 'chosen', groupIds: [group], unitIds: [] };
    expect(await bring(file(one('a'), one('b')), audience)).toMatchObject(counts({ new: 2 }));
    expect(await bring(file(one('a'), one('b')))).toMatchObject(counts({ same: 2 }));
    const all = await list();
    expect(all).toHaveLength(2);
    for (const event of all) {
      expect(event.audience).toMatchObject({ kind: 'chosen', groups: [{ id: group }] });
      expect(event.revision).toBe(0);
    }
  });

  it('moves an event that moved, and leaves who it is for', async () => {
    await bring(file(one('a')), EVERYONE);
    const [before] = await list();
    const moved = one('a', { startsAt: at(5), endsAt: at(5, 10) });
    expect(await bring(file(moved))).toMatchObject(counts({ changed: 1 }));
    const [after, ...others] = await list();
    expect(others).toEqual([]);
    expect(after).toMatchObject({ id: before!.id, startsAt: at(5), revision: 1 });
    expect(after!.audience).toEqual(before!.audience);
    expect(await auditAbout(t.db, before!.id)).toHaveLength(2);
  });

  it('takes away the times of an event that it no longer has, and nothing else', async () => {
    await madeEvent(t.db, admin, { title: 'By hand' });
    await bring(file(one('a', { part: '1' }), one('a', { part: '2', title: 'second' })));
    expect(await bring(file(one('a', { part: '1' })))).toMatchObject(counts({ gone: 1, same: 1 }));
    expect((await titles()).toSorted()).toEqual(['By hand', 'a']);
    // Another file says nothing about the first one.
    await bring(file(one('b')));
    expect((await titles()).toSorted()).toEqual(['By hand', 'a', 'b']);
  });

  it('takes nothing away of an event it does not tell all of', async () => {
    await bring(file(one('a', { part: '1' }), one('a', { part: '2', title: 'second' })));
    const partly = { events: [one('a', { part: '1' })], whole: [], isOver: () => false };
    expect(await bring(partly)).toMatchObject(counts({ same: 1 }));
    expect(await titles()).toHaveLength(2);
  });

  it('leaves what is over as it was', async () => {
    const past = { startsAt: at(-3), endsAt: at(-3, 10) };
    await bring(file(one('a', { part: '1', ...past }), one('a', { part: '2' })));
    expect(await bring(file(one('a', { part: '2' })))).toMatchObject(counts({ same: 1 }));
    expect(await list(true)).toHaveLength(1);
  });

  it('keeps an event that is over in the file, but was put off by hand', async () => {
    await bring(file(one('a')));
    const [event] = await list();
    await save(t.db, admin, event!, { startsAt: at(60), endsAt: at(60, 10) });
    const over = { events: [], whole: ['a'], isOver: () => true };
    expect(await bring(over)).toMatchObject(counts({}));
    expect(await list()).toMatchObject([{ id: event!.id, startsAt: at(60) }]);
  });

  it('has new times of an event for the people it is for, and shows first what goes away', async () => {
    const groupIds = [await seedGroup(t.db, org, { name: 'Drivers' })];
    await bring(file(one('a', { part: '1' })), { kind: 'chosen', groupIds, unitIds: [] });
    const later = file(one('a', { part: '2' }), one('b'));
    const outcome = await bring(later);
    expect(outcome).toMatchObject(counts({ new: 2, gone: 1, following: 1 }));
    expect(outcome.ok && outcome.plan.steps.map(({ state }) => state)).toEqual([
      ...['gone', 'new', 'new'],
    ]);
    const kinds = (await list()).map(({ title, audience }) => [title, audience.kind]);
    expect(new Map(kinds as [string, string][])).toEqual(
      new Map([
        ['a', 'chosen'],
        ['b', 'everyone'],
      ]),
    );
  });

  it('moves a whole series to another hour for the people it is for, without asking', async () => {
    const groupIds = [await seedGroup(t.db, org, { name: 'Drivers' })];
    const forGroup: EventAudience = { kind: 'chosen', groupIds, unitIds: [] };
    await bring(file(one('a', { part: '1' }), one('a', { part: '2' })), forGroup);
    const moved = file(one('a', { part: '3' }), one('a', { part: '4' }));
    const asked = { file: moved, seen: await keyOf(moved), limit: LIMIT };
    expect(await importCalendarEvents(t.db, admin, RIGHTS, asked)).toMatchObject(
      counts({ new: 2, gone: 2, following: 2 }),
    );
    expect((await list()).map(({ audience }) => audience)).toMatchObject([
      { kind: 'chosen', groups: [{ id: groupIds[0] }] },
      { kind: 'chosen', groups: [{ id: groupIds[0] }] },
    ]);
  });

  it('asks who new times are for when those of the series are for different people', async () => {
    const groupIds = [await seedGroup(t.db, org, { name: 'Drivers' })];
    const forGroup: EventAudience = { kind: 'chosen', groupIds, unitIds: [] };
    const last = one('a', { part: '2', startsAt: at(5), endsAt: at(5, 10) });
    await bring(file(one('a', { part: '1' }), last), forGroup);
    const [, opened] = await list();
    await save(t.db, admin, opened!, { ...last, audience: EVERYONE });
    const next = file(one('a', { part: '1' }), last, one('a', { part: '3' }));
    const outcome = await check(next);
    expect(outcome).toMatchObject(counts({ new: 1, same: 2, following: 0 }));
    expect(outcome).toMatchObject({ plan: { unclear: ['a'] } });
    const asked = { file: next, seen: await keyOf(next), limit: LIMIT };
    expect(await importCalendarEvents(t.db, admin, RIGHTS, asked)).toEqual(refused('ask_audience'));
    expect(await list()).toHaveLength(2);
    expect(await sent(next, asked.seen, forGroup)).toMatchObject(counts({ new: 1, same: 2 }));
    expect((await list()).filter(({ audience }) => audience.kind === 'chosen')).toHaveLength(2);
  });

  it('says which of its events are of a deleted course', async () => {
    const courseId = await seedCourse(t.db, org);
    await bring(file(one('a')), { kind: 'course', courseId });
    const deleted = { deletedAt: new Date(), published: false };
    await t.db.update(courses).set(deleted).where(eq(courses.id, courseId));
    expect(await check(file(one('a')))).toMatchObject(counts({ same: 1, hidden: 1 }));
  });

  it('keeps a change made by hand when the same file comes again', async () => {
    await bring(file(one('a')));
    const [event] = await list();
    await save(t.db, admin, event!, { title: 'By hand' });
    expect(await bring(file(one('a')))).toMatchObject(counts({ same: 1 }));
    expect(await titles()).toEqual(['By hand']);
  });
});

describe('a file is refused', () => {
  it('when the calendar is no longer as its sender saw it', async () => {
    await bring(file(one('a')));
    const next = file(one('a', { title: 'New name' }));
    const seen = await keyOf(next);
    const [event] = await list();
    await save(t.db, admin, event!, { title: 'By hand' });
    expect(await sent(next, seen)).toEqual(refused('changed'));
    expect(await titles()).toEqual(['By hand']);
  });

  it('when there would be too many events to come, but one that takes the place of others is not', async () => {
    await bring(file(one('a', { part: '1' }), one('a', { part: '2' }), one('a', { part: '3' })));
    expect(await check(file(one('b')))).toEqual(refused('too_many'));
    expect(await sent(file(one('b')), 'any')).toEqual(refused('too_many'));
    expect(await bring(file(one('a', { part: '4' })))).toMatchObject(
      counts({ new: 1, gone: 3, following: 1 }),
    );
  });

  it('from somebody who may not plan for everybody, and for a group that is gone', async () => {
    const author = await seedActor(t.db, org, 'author');
    const given = file(one('a'));
    const seen = await keyOf(given);
    expect(await sent(given, seen, EVERYONE, author)).toEqual(refused('not_allowed'));
    const gone: EventAudience = { kind: 'chosen', groupIds: [crypto.randomUUID()], unitIds: [] };
    expect(await sent(given, seen, gone)).toEqual(refused('no_audience'));
    expect(await list()).toEqual([]);
  });
});

it('knows nothing of the same file in another company', async () => {
  await bring(file(one('a')));
  const other = await seedOrganisation(t.db);
  expect(await check(file(one('a')), LIMIT, other)).toMatchObject(counts({ new: 1 }));
  const theirs = await seedActor(t.db, other, 'it_admin');
  const moved = file(one('a', { title: 'Theirs' }));
  await sent(moved, await keyOf(moved, LIMIT, other), EVERYONE, theirs);
  expect(await titles()).toEqual(['a']);
  expect(await list(false, other)).toHaveLength(1);
});
