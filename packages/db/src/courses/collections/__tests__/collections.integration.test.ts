import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  finishedAt,
  hideItem,
  setHidden,
  setOpening,
} from '../../../__tests__/course-item-seeds.js';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { COLLECTION_FORM, ENTRY_FIELDS } from '../../../__tests__/module-seeds.js';
import { expiresIn, giveCertificates, renew } from '../../../__tests__/renewal-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '../../../__tests__/test-db.js';
import * as schema from '../../../schema.js';
import { addEntry, listCourseEntries, MAX_ENTRIES_EACH, removeEntry } from '../index.js';
import { joined, says, seedCollection } from './collection-world.js';

const { auditEvents, collectionEntries, courses, enrolments, users } = schema;
const WAITS = { approval: true, entriesNeeded: 1 };

let t: OpenTestDb;
let org: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
});
afterAll(async () => {
  await t.close();
});

type Seeded = Awaited<ReturnType<typeof seedCollection>>;

const auditOf = (courseId: string) =>
  t.db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, org))
    .then((rows) =>
      rows.filter(
        ({ details }) => (details as { courseId?: string } | null)?.courseId === courseId,
      ),
    );

describe('adding to a collection', () => {
  it('completes the lesson with enough entries, and keeps it completed', async () => {
    const { id, first } = await seedCollection(t.db, org);
    const one = await first.added('One');
    expect(await finishedAt(t.db, id)).toBeNull();
    await first.added('Two');
    expect(await finishedAt(t.db, id)).not.toBeNull();
    expect(await first.list()).toMatchObject({ counted: 2 });
    expect(await first.remove(one.id)).toEqual({ status: 'removed' });
    expect(await first.list()).toMatchObject({ counted: 1 });
    expect(await finishedAt(t.db, id)).not.toBeNull();
  });

  it('adds one entry for one id, whatever is sent again with it', async () => {
    const { first } = await seedCollection(t.db, org);
    const id = randomUUID();
    await first.add('One', id);
    expect(await first.add('One', id)).toMatchObject({ status: 'saved' });
    expect(await first.add('Another', id)).toEqual({ status: 'changed' });
    expect(await first.words()).toEqual(['One']);
  });

  it('waits when the lesson opens later than it did, and what is finished stays to read', async () => {
    const { first, items } = await seedCollection(t.db, org);
    const one = await first.added('One');
    const close = () => setOpening(t.db, items[0], { opensAfterDays: 1 });
    const closed = { status: 'opens_after' };
    await close();
    expect([await first.add('Two'), await first.list()]).toEqual([closed, closed]);
    await setOpening(t.db, items[0]);
    await first.added('Two');
    await close();
    expect(await first.words()).toEqual(['Two', 'One']);
    expect([await first.add('Three'), await first.change(one, 'Uno')]).toEqual([closed, closed]);
    expect(await first.remove(one.id)).toEqual(closed);
  });

  it('tells nobody that an id is in use elsewhere', async () => {
    const { first } = await seedCollection(t.db, org);
    const other = await seedCollection(t.db, org);
    const { id } = await first.added();
    expect(await other.first.add('Onboarding', id)).toEqual({ status: 'changed' });
    expect(await other.first.words()).toEqual([]);
  });

  it('refuses answers that do not fit the form, and one entry too many', async () => {
    const { first } = await seedCollection(t.db, org);
    const { mine } = first;
    const unfit = { ...mine, id: randomUUID(), check: () => null };
    expect(await addEntry(t.db, unfit)).toEqual({ status: 'unfit' });
    await t.db.insert(collectionEntries).values(
      Array.from({ length: MAX_ENTRIES_EACH }, () => ({
        id: randomUUID(),
        organisationId: org,
        attemptId: mine.attemptId,
        answers: says('Filler')(),
        approvedAt: new Date(),
      })),
    );
    expect(await first.add('One more')).toEqual({ status: 'full' });
  });

  it.each([
    ['hidden', 'item_not_found', ({ items }: Seeded) => setHidden(t.db, items[0])],
    ['taken out', 'item_not_found', ({ items }: Seeded) => hideItem(t.db, items[0])],
    [
      'in a course that is not published',
      'not_published',
      ({ courseId }: Seeded) =>
        t.db.update(courses).set({ published: false }).where(eq(courses.id, courseId)),
    ],
    [
      'no longer theirs',
      'not_enrolled',
      ({ id }: Seeded) =>
        t.db.update(enrolments).set({ removedAt: new Date() }).where(eq(enrolments.id, id)),
    ],
  ])('is closed to a learner once it is %s', async (_what, status, close) => {
    const seeded = await seedCollection(t.db, org);
    const entry = await seeded.first.added();
    await close(seeded);
    expect(await seeded.first.list()).toEqual({ status });
    expect(await seeded.first.add('More')).toEqual({ status });
    expect(await seeded.first.change(entry, 'More')).toEqual({ status });
    expect(await seeded.first.remove(entry.id)).toEqual({ status });
  });
});

describe('who reads an entry', () => {
  it('is everyone in the course, by name and newest first', async () => {
    const seeded = await seedCollection(t.db, org);
    const other = await seeded.join(await seedPerson(t.db, org));
    await seeded.first.added('One');
    await other.added('Two');
    expect(await seeded.first.words()).toEqual(['Two', 'One']);
    const nobody = await seedCollection(t.db, org);
    expect(await nobody.first.words()).toEqual([]);
  });

  it('is only who wrote it and the authors, when the form says so', async () => {
    const seeded = await seedCollection(t.db, org, { seenBy: 'authors' });
    const other = await seeded.join(await seedPerson(t.db, org));
    await seeded.first.added('One');
    await other.added('Two');
    expect(await seeded.first.words()).toEqual(['One']);
    expect(await other.words()).toEqual(['Two']);
    expect(await seeded.listed()).toEqual(['Two', 'One']);
  });

  it('stays who it was when the form is opened to everyone later', async () => {
    const seeded = await seedCollection(t.db, org, { seenBy: 'authors' });
    const { first, setForm } = seeded;
    const other = await seeded.join(await seedPerson(t.db, org));
    const old = await first.added('One');
    await setForm({ seenBy: 'everyone' });
    expect(await other.words()).toEqual([]);
    expect(await other.words('one')).toEqual([]);
    await first.added('Two');
    expect(await other.words()).toEqual(['Two']);
    expect(await first.change(old, 'Still mine')).toMatchObject({ status: 'saved' });
    expect(await other.words()).toEqual(['Two']);
    expect(await first.words()).toEqual(['Two', 'Still mine']);
    expect(await seeded.listed()).toEqual(['Two', 'Still mine']);
  });

  it('is only the authors for what was changed while they alone saw it', async () => {
    const seeded = await seedCollection(t.db, org);
    const { first, setForm } = seeded;
    const other = await seeded.join(await seedPerson(t.db, org));
    const entry = await first.added('One');
    await setForm({ seenBy: 'authors' });
    await first.change(entry, 'In private');
    await setForm({ seenBy: 'everyone' });
    expect(await other.words()).toEqual([]);
  });

  it('is who the page said, when the form was opened just before it was sent', async () => {
    const seeded = await seedCollection(t.db, org);
    const { mine } = seeded.first;
    const other = await seeded.join(await seedPerson(t.db, org));
    const sent = { ...mine, id: randomUUID(), check: says('One'), seenBy: 'authors' as const };
    expect(await addEntry(t.db, sent)).toMatchObject({ status: 'saved' });
    expect(await seeded.first.words()).toEqual(['One']);
    expect(await other.words()).toEqual([]);
  });

  it('is nobody else while it waits, and the lesson waits with it', async () => {
    const seeded = await seedCollection(t.db, org, WAITS);
    const other = await seeded.join(await seedPerson(t.db, org));
    const entry = await seeded.first.added('One');
    expect(await seeded.first.words()).toEqual(['One']);
    expect(await other.words()).toEqual([]);
    expect([await seeded.listed('waiting'), await seeded.listed()]).toEqual([['One'], []]);
    expect(await finishedAt(t.db, seeded.id)).toBeNull();
    expect(await seeded.approve(entry)).toMatchObject({ status: 'saved' });
    expect(await other.words()).toEqual(['One']);
    expect(await finishedAt(t.db, seeded.id)).not.toBeNull();
  });

  it('is nobody while its writer is out of the course or switched off', async () => {
    const seeded = await seedCollection(t.db, org);
    const userId = await seedPerson(t.db, org);
    const other = await seeded.join(userId);
    await other.added('Two');
    const status = async (to: 'active' | 'deactivated') => {
      await t.db
        .update(users)
        .set({ status: to, deactivatedAt: to === 'active' ? null : new Date() })
        .where(eq(users.id, userId));
      return seeded.first.words();
    };
    expect(await status('deactivated')).toEqual([]);
    expect(await status('active')).toEqual(['Two']);
    const theirs = and(eq(enrolments.userId, userId), eq(enrolments.courseId, seeded.courseId));
    await t.db.update(enrolments).set({ removedAt: new Date() }).where(theirs);
    expect(await seeded.first.words()).toEqual([]);
  });

  it('is never another company', async () => {
    const { first, courseId } = await seedCollection(t.db, org);
    const { id: entryId } = await first.added();
    const elsewhere = await seedOrganisation(t.db);
    const asked = { organisationId: elsewhere, courseId, show: 'shown' as const, limit: 50 };
    expect(await listCourseEntries(t.db, asked)).toBeUndefined();
    const at = { courseId, entryId };
    expect(await removeEntry(t.db, unnamed(elsewhere), at)).toEqual({ status: 'not_found' });
    expect(await first.words()).toHaveLength(1);
  });
});

describe('searching', () => {
  it('looks in names and answers, and not in a field that was taken out', async () => {
    const { first } = await seedCollection(t.db, org);
    const { mine } = first;
    await first.added('Onboarding');
    await first.added('100% ready');
    const check = () => [...says('Plain')(), ...says('Secret', ENTRY_FIELDS.gone)()];
    await addEntry(t.db, { ...mine, id: randomUUID(), check });
    expect(await first.words('onBOARD')).toEqual(['Onboarding']);
    expect(await first.words('0%')).toEqual(['100% ready']);
    expect(await first.words('secret')).toEqual([]);
    await t.db.update(users).set({ displayName: 'Ada Example' }).where(eq(users.id, mine.userId));
    expect(await first.words('ada')).toHaveLength(3);
  });
});

describe('changing and removing', () => {
  it('is for one’s own entries only', async () => {
    const seeded = await seedCollection(t.db, org);
    const other = await seeded.join(await seedPerson(t.db, org));
    const entry = await seeded.first.added('One');
    expect(await other.change(entry, 'Mine now')).toEqual({ status: 'no_entry' });
    expect(await other.remove(entry.id)).toEqual({ status: 'no_entry' });
    expect(await seeded.first.words()).toEqual(['One']);
  });

  it('waits again after a change where entries are approved', async () => {
    const seeded = await seedCollection(t.db, org, WAITS);
    const entry = await seeded.first.added('One');
    await seeded.approve(entry);
    expect(await seeded.first.change(entry, 'Two')).toMatchObject({ status: 'saved' });
    expect([await seeded.listed('waiting'), await seeded.listed()]).toEqual([['Two'], []]);
    expect(await finishedAt(t.db, seeded.id)).not.toBeNull();
  });

  it('is refused to who read an older version, and so is approving it', async () => {
    const seeded = await seedCollection(t.db, org, WAITS);
    const entry = await seeded.first.added('One');
    const old = { ...entry, updatedAt: new Date(entry.updatedAt.getTime() - 1000) };
    expect(await seeded.first.change(old, 'Two')).toEqual({ status: 'changed' });
    expect(await seeded.approve(old)).toEqual({ status: 'changed' });
    expect(await seeded.listed('waiting')).toEqual(['One']);
  });

  it('keeps what was written in a field that is gone, and shows it once it is back', async () => {
    const { first, setForm } = await seedCollection(t.db, org);
    const check = () => [...says('New')(), ...says('Kept', ENTRY_FIELDS.gone)()];
    const added = await addEntry(t.db, { ...first.mine, id: randomUUID(), check });
    if (added.status !== 'saved') {
      throw new Error(added.status);
    }
    await first.change(added.entry.entry, 'Newer');
    const fields = COLLECTION_FORM.fields.map(({ id, label }) => ({
      ...{ id, label },
      type: 'short_text' as const,
      required: false,
    }));
    await setForm({ fields });
    expect(await first.words('kept')).toEqual(['Newer']);
  });

  it('keeps what was written in a field that came back after the page was read', async () => {
    const { first, setForm } = await seedCollection(t.db, org);
    const check = () => [...says('New')(), ...says('Kept', ENTRY_FIELDS.gone)()];
    const added = await addEntry(t.db, { ...first.mine, id: randomUUID(), check });
    if (added.status !== 'saved') {
      throw new Error(added.status);
    }
    const fields = COLLECTION_FORM.fields.map(({ id, label }) => ({
      ...{ id, label },
      type: 'short_text' as const,
      required: false,
    }));
    await setForm({ fields });
    const changed = await first.change(added.entry.entry, 'Newer');
    expect(await first.words('kept')).toEqual(['Newer']);
    if (changed.status !== 'saved') {
      throw new Error(changed.status);
    }
    // Once it was on the page, leaving it empty takes it out.
    const asked = fields.map(({ id }) => id);
    await first.change(changed.entry.entry, 'Newest', asked);
    expect(await first.words('kept')).toEqual([]);
  });
});

describe('the author side', () => {
  it('approves and removes with a record that says nothing of the content', async () => {
    const seeded = await seedCollection(t.db, org, WAITS);
    const entry = await seeded.first.added('Very private words');
    await seeded.approve(entry);
    expect(await seeded.approve(entry)).toMatchObject({ status: 'saved' });
    expect(await seeded.takeOut(entry.id)).toEqual({ status: 'removed' });
    expect(await seeded.takeOut(entry.id)).toEqual({ status: 'not_found' });
    expect(await seeded.first.words()).toEqual([]);
    const events = await auditOf(seeded.courseId);
    const details = { courseId: seeded.courseId, itemId: seeded.items[0] };
    expect(events.filter(({ action }) => action.startsWith('enrolment.entry_'))).toMatchObject([
      { action: 'enrolment.entry_approved', targetId: seeded.userId, details },
      { action: 'enrolment.entry_removed', targetId: seeded.userId, details },
    ]);
    expect(JSON.stringify(events)).not.toContain('private');
  });

  it('approves nothing in a course that is not published', async () => {
    const seeded = await seedCollection(t.db, org, WAITS);
    const entry = await seeded.first.added();
    const isIt = eq(courses.id, seeded.courseId);
    await t.db.update(courses).set({ published: false }).where(isIt);
    expect(await seeded.approve(entry)).toEqual({ status: 'not_published' });
  });
});

it('counts only what is added after a renewal, and still shows what came before', async () => {
  const seeded = await seedCollection(t.db, org, { entriesNeeded: 1 });
  await giveCertificates(t.db, seeded);
  const before = await seeded.first.added('Before');
  await expiresIn(t.db, seeded, 20);
  expect(await renew(t.db, seeded)).toMatchObject({ status: 'started' });
  const now = await joined(t.db, seeded, seeded.userId);
  expect(now.mine.attemptId).not.toBe(seeded.first.mine.attemptId);
  expect(await now.list()).toMatchObject({ status: 'found', counted: 0 });
  expect(await now.words()).toEqual(['Before']);
  expect(await now.remove(before.id)).toEqual({ status: 'removed' });
  await now.added('After');
  expect(await now.list()).toMatchObject({ counted: 1 });
});

it('goes with the person who wrote it', async () => {
  const { first, userId } = await seedCollection(t.db, org);
  const { id } = await first.added();
  await t.db.delete(users).where(eq(users.id, userId));
  expect(await t.db.$count(collectionEntries, eq(collectionEntries.id, id))).toBe(0);
});
