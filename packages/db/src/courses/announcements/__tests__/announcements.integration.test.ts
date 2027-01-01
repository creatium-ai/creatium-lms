import { and, eq, like, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { unnamed } from '../../../__tests__/course-seeds.js';
import { seedActor } from '../../../__tests__/people.js';
import { openTestDb, type OpenTestDb } from '../../../__tests__/test-db.js';
import { DAILY_NOTIFICATIONS } from '../../../notifications/index.js';
import { auditEvents, courseAnnouncements, enrolments } from '../../../schema.js';
import { copyCourse } from '../../copy/index.js';
import { deleteCourse } from '../../delete.js';
import { restoreCourse } from '../../restore.js';
import { deleteAnnouncement, editAnnouncement, shortened } from '../index.js';
import { announcementWorld, rights, words } from './world.js';

let db: OpenTestDb['db'];
let close: OpenTestDb['close'];
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

const recorded = async (organisationId: string) =>
  (
    await db
      .select()
      .from(auditEvents)
      .where(
        and(
          eq(auditEvents.organisationId, organisationId),
          like(auditEvents.action, 'course.announcement%'),
        ),
      )
      .orderBy(auditEvents.action)
  ).map(({ action, targetId, details }) => ({ action, targetId, details }));

describe('who sees the announcements of a course', () => {
  it('shows them, newest first, only to someone who is in it', async () => {
    const { add, seenBy, userId, outsider } = await announcementWorld(db);
    await add({ title: 'First' });
    await add({ title: 'Second' });
    expect((await seenBy(userId))?.map(({ title }) => title)).toEqual(['Second', 'First']);
    expect(await seenBy(outsider)).toBeUndefined();
  });

  it.each([
    ['their access ended', { endsAt: new Date(0) }],
    ['they were taken out', { removedAt: new Date() }],
  ])('hides them once %s', async (_what, set) => {
    const { add, seenBy, userId } = await announcementWorld(db);
    await add();
    expect(await seenBy(userId)).toHaveLength(1);
    await db.update(enrolments).set(set).where(eq(enrolments.userId, userId));
    expect(await seenBy(userId)).toBeUndefined();
  });

  it('hides those of a draft from everyone but its authors', async () => {
    const { add, seenBy, userId, all, change } = await announcementWorld(db, { published: false });
    await add();
    expect(await seenBy(userId)).toBeUndefined();
    expect(await all()).toHaveLength(1);
    await change({ published: true });
    expect(await seenBy(userId)).toHaveLength(1);
  });

  it('knows no course of another company', async () => {
    const mine = await announcementWorld(db);
    const other = await announcementWorld(db);
    await other.add();
    expect(await mine.add({ courseId: other.courseId })).toEqual({ status: 'not_found' });
    expect(await other.all()).toHaveLength(1);
  });
});

describe('sending one as a notification', () => {
  it('reaches the people in the course once, however often it is asked', async () => {
    const { add, sent, userId, courseId, all } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id, notify: true });
    expect(await add({ id, notify: true })).toMatchObject({ status: 'saved' });
    const { notifications, people } = await sent();
    expect(people).toEqual([userId]);
    expect(notifications).toMatchObject([
      { id, title: words.title, message: words.text, courseId, audience: 'course' },
    ]);
    expect(await all()).toMatchObject([{ id, sent: { recipients: 1, opened: 0 } }]);
  });

  it.each([
    ['other words', { title: 'Another' }],
    ['another text', { text: 'Another.' }],
    ['the notification ticked only now', { notify: true }],
  ])('does not call it saved when it is asked again with %s', async (_what, more) => {
    const { add, all, sent } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id });
    expect(await add({ id, ...more })).toEqual({ status: 'differs' });
    expect(await add({ id })).toMatchObject({ status: 'saved' });
    expect(await all()).toMatchObject([{ ...words, sent: null }]);
    expect((await sent()).notifications).toEqual([]);
  });

  it('sends nothing unless it is asked to', async () => {
    const { add, sent, all } = await announcementWorld(db);
    await add();
    expect((await sent()).notifications).toEqual([]);
    expect(await all()).toMatchObject([{ sent: null, editedAt: null }]);
  });

  it('keeps nothing of one that may not be sent', async () => {
    const { add, all, organisationId, author } = await announcementWorld(db);
    await db.insert(auditEvents).values(
      Array.from({ length: DAILY_NOTIFICATIONS }, () => ({
        organisationId,
        actorType: 'person' as const,
        actorId: author.id,
        action: 'notification.created',
        targetType: 'notification',
        targetId: crypto.randomUUID(),
        details: {},
      })),
    );
    expect(await add({ notify: true })).toEqual({ status: 'limit' });
    expect(await all()).toEqual([]);
    expect(await add()).toMatchObject({ status: 'saved' });
  });

  it('refuses to send people to a draft', async () => {
    const { add, all } = await announcementWorld(db, { published: false });
    expect(await add({ notify: true })).toEqual({ status: 'not_published' });
    expect(await all()).toEqual([]);
  });

  it('does not send a deleted one again', async () => {
    const { add, author, courseId, sent } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id, notify: true });
    expect(await deleteAnnouncement(db, author, rights, { courseId, id })).toBe('deleted');
    expect(await add({ id, notify: true })).toEqual({ status: 'taken' });
    expect((await sent()).notifications).toHaveLength(1);
  });

  it('cuts what is too long for a notification, where an emoji counts as two', () => {
    expect(shortened('a'.repeat(300))).toBe('a'.repeat(300));
    expect(shortened('a'.repeat(301))).toBe(`${'a'.repeat(299)}…`);
    expect(shortened('😀'.repeat(150))).toBe('😀'.repeat(150));
    // Fewer than 300 characters, and still too long.
    expect(shortened('😀'.repeat(151))).toBe(`${'😀'.repeat(149)}…`);
    expect(shortened(`a${'😀'.repeat(200)}`)).toBe(`a${'😀'.repeat(149)}…`);
  });
});

describe('changing one', () => {
  it('keeps the new words, sends nothing and records it', async () => {
    const { add, author, courseId, organisationId, sent, all } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id, notify: true });
    const edit = { courseId, id, title: 'Moved', text: words.text, was: words };
    const saved = await editAnnouncement(db, author, rights, edit);
    expect(saved).toMatchObject({ status: 'saved', announcement: { title: 'Moved' } });
    expect(await editAnnouncement(db, author, rights, edit)).toEqual(saved);
    expect((await all())?.[0].editedAt).not.toBeNull();
    expect((await sent()).notifications).toMatchObject([{ title: words.title }]);
    await deleteAnnouncement(db, author, rights, { courseId, id });
    expect(await recorded(organisationId)).toEqual([
      expect.objectContaining({ action: 'course.announcement_added', targetId: courseId }),
      expect.objectContaining({
        action: 'course.announcement_changed',
        details: { title: 'Moved' },
      }),
      expect.objectContaining({
        action: 'course.announcement_deleted',
        details: { title: 'Moved' },
      }),
    ]);
  });

  it('refuses the second of two people who change it at once', async () => {
    const { add, author, courseId, all } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id });
    const by = (text: string) =>
      editAnnouncement(db, author, rights, { ...words, courseId, id, text, was: words });
    expect(await by('Mine')).toMatchObject({ status: 'saved' });
    expect(await by('Theirs')).toEqual({ status: 'changed_meanwhile', fields: ['text'] });
    expect(await all()).toMatchObject([{ text: 'Mine' }]);
  });

  it('needs the right to change courses, asked again inside', async () => {
    const { organisationId, courseId, add } = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id });
    const manager = await seedActor(db, organisationId, 'manager');
    const key = { courseId, id };
    expect(await deleteAnnouncement(db, manager, rights, key)).toBe('not_allowed');
    expect(await editAnnouncement(db, manager, rights, { ...key, ...words, was: words })).toEqual({
      status: 'not_allowed',
    });
  });

  it('finds none under another course or in another company', async () => {
    const { add, author } = await announcementWorld(db);
    const other = await announcementWorld(db);
    const id = crypto.randomUUID();
    await add({ id });
    const theirs = { courseId: other.courseId, id };
    expect(await deleteAnnouncement(db, author, rights, theirs)).toBe('not_found');
    expect(await deleteAnnouncement(db, other.author, rights, theirs)).toBe('not_found');
  });
});

describe('what happens to the course', () => {
  it('leaves them out of a copy', async () => {
    const { add, courseId, organisationId } = await announcementWorld(db);
    await add();
    const copied = await copyCourse(db, unnamed(organisationId), courseId);
    expect(copied).toHaveProperty('course');
    const rows = await db
      .select({ courseId: courseAnnouncements.courseId })
      .from(courseAnnouncements)
      .where(eq(courseAnnouncements.organisationId, organisationId));
    expect(rows).toEqual([{ courseId }]);
  });

  it('hides them with a deleted course, and brings them back with it', async () => {
    const { add, courseId, organisationId, all } = await announcementWorld(db);
    await db.delete(enrolments).where(eq(enrolments.courseId, courseId));
    await add();
    expect(await deleteCourse(db, unnamed(organisationId), courseId)).toBe('deleted');
    expect(await all()).toBeUndefined();
    expect(await add()).toEqual({ status: 'not_found' });
    await restoreCourse(db, unnamed(organisationId), courseId);
    expect(await all()).toHaveLength(1);
    await db.execute(sql`delete from courses where id=${courseId}`);
    const left = eq(courseAnnouncements.courseId, courseId);
    expect(await db.$count(courseAnnouncements, left)).toBe(0);
  });
});
