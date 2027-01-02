import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { seedCourse } from '../../__tests__/course-seeds.js';
import { seedGroup } from '../../__tests__/groups.js';
import { auditAbout, seedActor } from '../../__tests__/people.js';
import {
  openTestDb,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { nameParties } from '../../audit-log/parties.js';
import { type PeopleActor } from '../../people/types.js';
import { calendarEventAudience } from '../../schema.js';
import { createCalendarEvent, deleteCalendarEvent } from '../change.js';
import { findCalendarEvent, listCalendarEvents } from '../read.js';
import { type NewCalendarEvent } from '../types.js';
import { at, LIMIT, madeEvent, newEvent, RIGHTS, save } from './seeds.js';

let t: OpenTestDb;
let org: string;
let admin: PeopleActor;
let author: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
  author = await seedActor(t.db, org, 'author');
});

const all = () => ({ organisationId: org, all: true });
const now = (id: string) => findCalendarEvent(t.db, all(), id);
const coming = { past: false, limit: 100 };
const create = (actor: PeopleActor, event: NewCalendarEvent, id: string = crypto.randomUUID()) =>
  createCalendarEvent(t.db, actor, RIGHTS, { id, limit: LIMIT, event });
const remove = (actor: PeopleActor, seen: { id: string; revision: number }) =>
  deleteCalendarEvent(t.db, actor, RIGHTS, { id: seen.id, revision: seen.revision });
const refused = (reason: string) => ({ ok: false, refused: reason });
const titles = async (past: boolean) =>
  (await listCalendarEvents(t.db, all(), { past, limit: 100 })).map(({ title }) => title);

describe('a new event', () => {
  it('has all that was given, with the names of who it is for', async () => {
    const groupId = await seedGroup(t.db, org, { name: 'Newcomers' });
    const unitId = await seedUnit(t.db, org, { name: 'North' });
    const audience = { kind: 'chosen' as const, groupIds: [groupId], unitIds: [unitId] };
    const event = newEvent({ audience });
    const made = await create(admin, event);
    expect(made).toEqual({
      ok: true,
      event: {
        ...event,
        id: expect.any(String),
        revision: 0,
        audience: {
          kind: 'chosen',
          groups: [{ id: groupId, name: 'Newcomers' }],
          units: [{ id: unitId, name: 'North' }],
        },
      },
    });
  });

  it('is made once for one try, and refused when the same try asks for another', async () => {
    const id = crypto.randomUUID();
    const first = await create(admin, newEvent(), id);
    expect(await create(admin, newEvent(), id)).toEqual(first);
    expect(await create(admin, newEvent({ title: 'Other' }), id)).toEqual(
      refused('made_otherwise'),
    );
    expect(await listCalendarEvents(t.db, all(), coming)).toHaveLength(1);
  });

  it('is refused over the limit, which counts only those to come', async () => {
    await madeEvent(t.db, admin, { startsAt: at(-3), endsAt: at(-3, 10) });
    for (let made = 0; made < LIMIT; made++) {
      await madeEvent(t.db, admin);
    }
    expect(await create(admin, newEvent())).toEqual(refused('too_many'));
    const past = newEvent({ startsAt: at(-5), endsAt: at(-5, 10) });
    expect(await create(admin, past)).toMatchObject({ ok: true });
  });

  it('is for nobody of another company', async () => {
    const other = await seedOrganisation(t.db);
    const audiences: NewCalendarEvent['audience'][] = [
      { kind: 'course', courseId: await seedCourse(t.db, other) },
      { kind: 'chosen', groupIds: [await seedGroup(t.db, other)], unitIds: [] },
      { kind: 'chosen', groupIds: [], unitIds: [await seedUnit(t.db, other)] },
    ];
    for (const audience of audiences) {
      expect(await create(admin, newEvent({ audience }))).toEqual(refused('no_audience'));
    }
  });
});

describe('someone who manages courses alone', () => {
  it('plans for the people of a course, and sees no other event', async () => {
    const courseId = await seedCourse(t.db, org);
    const wide = await madeEvent(t.db, admin);
    const own = await madeEvent(t.db, author, { audience: { kind: 'course', courseId } });
    const scope = { organisationId: org, all: false };
    const seen = await listCalendarEvents(t.db, scope, coming);
    expect(seen.map(({ id }) => id)).toEqual([own.id]);
    expect(await create(author, newEvent())).toEqual(refused('not_allowed'));
    expect(await save(t.db, author, own, {})).toEqual(refused('not_allowed'));
    expect(await save(t.db, author, wide, {})).toEqual(refused('not_found'));
    expect(await remove(author, wide)).toEqual(refused('not_found'));
    expect(await remove(author, own)).toEqual({ ok: true });
  });

  it('is asked for the right again when it is saved', async () => {
    const learner = await seedActor(t.db, org, 'learner');
    expect(await create(learner, newEvent())).toEqual(refused('not_allowed'));
  });
});

describe('a change', () => {
  it('is saved for the one who saw the event as it is', async () => {
    const event = await madeEvent(t.db, admin);
    const moved = { startsAt: at(4), endsAt: at(4, 10), place: null };
    const saved = await save(t.db, admin, event, moved);
    expect(saved).toMatchObject({ ok: true, event: { ...moved, revision: 1 } });
    expect(await save(t.db, admin, event, { title: 'Late' })).toEqual(refused('changed'));
    expect(await remove(admin, event)).toEqual(refused('changed'));
    expect(await now(event.id)).toMatchObject({ title: 'Town hall', revision: 1 });
  });

  it('that changes nothing makes no new revision', async () => {
    const event = await madeEvent(t.db, admin);
    expect(await save(t.db, admin, event, {})).toMatchObject({ ok: true, event: { revision: 0 } });
  });

  it('puts other groups in place of those it had', async () => {
    const [one, two] = [await seedGroup(t.db, org), await seedGroup(t.db, org)];
    const give = (id: string) => ({
      audience: { kind: 'chosen' as const, groupIds: [id], unitIds: [] },
    });
    const event = await madeEvent(t.db, admin, give(one));
    await save(t.db, admin, event, give(two));
    expect((await now(event.id))?.audience).toMatchObject({ groups: [{ id: two }] });
  });

  it('cannot bring back one that is over when the calendar is full', async () => {
    const past = await madeEvent(t.db, admin, { startsAt: at(-3), endsAt: at(-3, 10) });
    for (let made = 0; made < LIMIT; made++) {
      await madeEvent(t.db, admin);
    }
    expect(await save(t.db, admin, past, {})).toEqual(refused('too_many'));
  });
});

it('a deleted event is gone, with who it was for', async () => {
  const audience = { kind: 'chosen' as const, groupIds: [await seedGroup(t.db, org)], unitIds: [] };
  const event = await madeEvent(t.db, admin, { audience });
  expect(await remove(admin, event)).toEqual({ ok: true });
  expect(await now(event.id)).toBeUndefined();
  const left = await t.db.select().from(calendarEventAudience);
  expect(left.filter(({ eventId }) => eventId === event.id)).toEqual([]);
  expect(await remove(admin, event)).toEqual(refused('not_found'));
});

it('an event that is over moves to the past, a whole day once it is over everywhere', async () => {
  const hours = (count: number) => new Date(Date.now() + count * 60 * 60 * 1000);
  await madeEvent(t.db, admin, { title: 'Goes on', startsAt: hours(-1), endsAt: hours(1) });
  await madeEvent(t.db, admin, { title: 'Over', startsAt: hours(-3), endsAt: hours(-1) });
  const day = { allDay: true, startsAt: at(-3, 0), endsAt: at(-2, 0) };
  await madeEvent(t.db, admin, { title: 'Old day', ...day });
  expect(await titles(false)).toEqual(['Goes on']);
  expect(await titles(true)).toEqual(['Over', 'Old day']);
});

it('the audit log says who did what, and what a deleted event was called', async () => {
  const event = await madeEvent(t.db, admin);
  await save(t.db, admin, event, { title: 'All hands', note: 'Bring a cup' });
  await remove(admin, { id: event.id, revision: 1 });
  const log = await auditAbout(t.db, event.id);
  expect(log.map(({ action, details }) => [action, details])).toEqual([
    ['calendar_event.created', {}],
    ['calendar_event.changed', { changed: ['title', 'note'] }],
    ['calendar_event.deleted', { name: 'All hands' }],
  ]);
  const party = { type: 'calendar_event', id: event.id };
  const nameOf = await t.db.transaction((tx) => nameParties(tx, org, [party]));
  expect(nameOf(party.type, event.id)).toMatchObject({ name: 'All hands', status: 'deleted' });
});
