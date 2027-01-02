import { randomUUID } from 'node:crypto';
import { NewCalendarLink } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openTestDb,
  seedCalendarEvent,
  seedCourse,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from '@open-lms/db/testing';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loggedApp, type LoggedApp } from '../../__tests__/logged-app.js';
import { auditAbout } from '../../__tests__/people.js';
import { startSignIn, type SignIn } from '../../__tests__/sign-in.js';
import { readIcs } from '../../calendar/__tests__/read-ics.js';

const MINE = '/me/calendar-link';
const WEB = 'https://learn.example.test';
const ADDRESS = /^https:\/\/learn\.example\.test\/learner-api\/calendar\/([\w-]{43})\.ics$/;
const DUE = new Date('2027-01-12T23:59:59.999Z');

let t: OpenTestDb;
let signIn: SignIn;
let org: string;
let me: { userId: string; token: string };
let on: LoggedApp;

beforeAll(async () => {
  t = await openTestDb();
  signIn = await startSignIn(t.db);
});
afterAll(async () => {
  await signIn.idp.close();
  await t.close();
});
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  const userId = await seedPerson(t.db, org, { status: 'active', displayName: 'Riya Kept' });
  me = { userId, token: await signIn.tokenFor(userId) };
  on = appWith(WEB);
});

const appWith = (webOrigin: string | undefined) =>
  loggedApp({ db: t.db, authenticate: signIn.authenticate, invites: { webOrigin } });
const asMe = (method: 'get' | 'post' | 'delete') =>
  request(on.app)[method](MINE).set('authorization', `Bearer ${me.token}`);
const open = (key: string) => request(on.app).get(`/calendar/${key}`);

/** As the page does: a new one in place of the one it shows. */
const make = async () => asMe('post').send({ replaces: (await asMe('get')).body.since });

async function made(): Promise<string> {
  const { url } = NewCalendarLink.parse((await make()).body);
  return ADDRESS.exec(url)?.[1] ?? '';
}

async function enrolled(title: string, dueAt: Date | null = DUE) {
  const courseId = await seedCourse(t.db, org, { title });
  const [{ id }] = await t.db
    .insert(schema.enrolments)
    .values({ organisationId: org, userId: me.userId, courseId, dueAt, byHand: true })
    .returning();
  return { courseId, row: eq(schema.enrolments.id, id) };
}

describe('the link of the person who asks', () => {
  it('is off, then on since a moment, and its address is answered only once', async () => {
    expect((await asMe('get')).body).toEqual({ since: null });
    const res = await make();
    expect(res.status).toBe(200);
    expect(res.body.url).toMatch(ADDRESS);
    expect((await asMe('get')).body).toEqual({ since: res.body.since });
    expect((await asMe('delete')).body).toEqual({ since: null });
    expect((await asMe('get')).body).toEqual({ since: null });
  });

  it('needs a sign-in, unlike the calendar it opens', async () => {
    const answers = await Promise.all(
      (['get', 'post', 'delete'] as const).map((method) => request(on.app)[method](MINE)),
    );
    expect(answers.map(({ status }) => status)).toEqual([401, 401, 401]);
  });

  it('is not made where the install does not know its address', async () => {
    on = appWith(undefined);
    const res = await make();
    expect(res.status).toBe(409);
    expect((await asMe('get')).body).toEqual({ since: null });
  });

  // The first answer never came, or another window made it: the page still shows no link.
  it('is not made twice, and is replaced by whoever knows of it', async () => {
    const lost = NewCalendarLink.parse((await asMe('post').send({ replaces: null })).body);
    const again = await asMe('post').send({ replaces: null });
    expect([again.status, again.body.error.code]).toEqual([412, 'precondition_failed']);
    expect((await asMe('get')).body).toEqual({ since: lost.since });
    const next = await asMe('post').send({ replaces: lost.since });
    expect(next.status).toBe(200);
    const keys = [lost.url, next.body.url as string].map((url) => ADDRESS.exec(url)?.[1] ?? '');
    const answers = await Promise.all(keys.map(open));
    expect(answers.map(({ status }) => status)).toEqual([404, 200]);
  });

  it.each([undefined, {}, { replaces: 'yesterday' }, { replaces: null, url: 'x' }])(
    'is not made for a request that does not say what it replaces: %j',
    async (body) => {
      expect((await asMe('post').send(body)).status).toBe(400);
    },
  );

  it('is in the activity log and in the log lines by id, and its key is nowhere', async () => {
    const keys = [await made(), await made()];
    await open(keys[1]);
    await open(keys[0]);
    await asMe('delete');
    await asMe('delete');
    const events = on.lines().filter(({ msg }) => String(msg).startsWith('calendar'));
    expect(events.map(({ msg, userId, renewed }) => [msg, userId, renewed])).toEqual([
      ['calendar link made', me.userId, false],
      ['calendar link made', me.userId, true],
      ['calendar read', me.userId, undefined],
      ['calendar link ended', me.userId, undefined],
    ]);
    const audit = await auditAbout(t, me.userId);
    expect(audit.map(({ action }) => action).toSorted()).toEqual([
      'person.calendar_link_ended',
      'person.calendar_link_made',
      'person.calendar_link_renewed',
    ]);
    const kept = JSON.stringify([on.lines(), audit, await t.db.select().from(schema.auditEvents)]);
    for (const key of keys) {
      expect(kept).not.toContain(key);
      expect(kept).not.toContain(key.slice(0, 20));
    }
  });
});

describe('the calendar behind a link', () => {
  it('is a file with the title, day and link of each due course, and nothing about who', async () => {
    const { courseId } = await enrolled('Fire, water; and "air"');
    await enrolled('Without a day', null);
    const res = await open(await made());
    expect(res.status).toBe(200);
    expect(readIcs(res.text).entries).toEqual([
      expect.objectContaining({
        title: 'Due: Fire, water; and "air"',
        start: '20270112',
        url: `${WEB}/courses/${courseId}`,
      }),
    ]);
    const [person] = await t.db.select().from(schema.users).where(eq(schema.users.id, me.userId));
    for (const about of [person.displayName, person.email, person.id, org]) {
      expect(res.text).not.toContain(about);
    }
  });

  it('may be kept by nobody on the way, and names no address to the next page', async () => {
    const { headers } = await open(await made());
    expect(headers).toMatchObject({
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename=due-dates.ics',
      'cache-control': 'private, no-store',
      'referrer-policy': 'no-referrer',
      'x-content-type-options': 'nosniff',
      'x-robots-tag': 'noindex',
    });
    expect(headers).not.toHaveProperty('access-control-allow-origin');
    expect(headers).not.toHaveProperty('set-cookie');
  });

  it('answers HEAD without the file, and no other method', async () => {
    const path = `/calendar/${await made()}`;
    const head = await request(on.app).head(path);
    expect([head.status, head.text]).toEqual([200, undefined]);
    const others = await Promise.all(
      (['post', 'put', 'patch', 'delete'] as const).map((method) => request(on.app)[method](path)),
    );
    expect(others.map(({ status }) => status)).toEqual([404, 404, 404, 404]);
  });

  it('is whole and empty for someone with nothing due', async () => {
    expect(readIcs((await open(await made())).text).entries).toEqual([]);
  });

  it('follows a date that moves and a course that is finished', async () => {
    const { row } = await enrolled('Fire safety');
    const key = await made();
    const [before] = readIcs((await open(key)).text).entries;
    const dueAt = new Date('2027-02-01T23:59:59.999Z');
    await t.db.update(schema.enrolments).set({ dueAt }).where(row);
    const [after] = readIcs((await open(key)).text).entries;
    expect([after.uid, after.start]).toEqual([before.uid, '20270201']);
    await t.db.update(schema.enrolments).set({ completedAt: new Date() }).where(row);
    expect(readIcs((await open(key)).text).entries).toEqual([]);
  });

  it('carries the events for its owner: a changed one moves, a deleted one goes away', async () => {
    const key = await made();
    const id = await seedCalendarEvent(t.db, org, { title: 'Town hall', place: 'Hall A' });
    const row = eq(schema.calendarEvents.id, id);
    const read = async () => readIcs((await open(key)).text).entries;
    const [before] = await read();
    expect(before).toMatchObject({ title: 'Town hall', place: 'Hall A', revision: '0' });
    const next = { startsAt: new Date('2035-01-07T10:00:00Z'), revision: 1 };
    const endsAt = new Date('2035-01-07T11:00:00Z');
    await t.db
      .update(schema.calendarEvents)
      .set({ ...next, endsAt })
      .where(row);
    const after = await read();
    expect(after).toEqual([
      { ...before, start: '20350107T100000Z', end: '20350107T110000Z', revision: '1' },
    ]);
    await t.db.delete(schema.calendarEvents).where(row);
    expect(await read()).toEqual([]);
  });

  it('links to the LMS by its own address where companies have one', async () => {
    vi.stubEnv('COMPANY_ADDRESSES', 'true');
    const slug = `school-${randomUUID().slice(0, 8)}`;
    await t.db.update(schema.organisations).set({ slug }).where(eq(schema.organisations.id, org));
    const { courseId } = await enrolled('Fire safety');
    const [entry] = readIcs((await open(await made())).text).entries;
    vi.unstubAllEnvs();
    expect(entry.url).toBe(`${WEB}/${slug}/courses/${courseId}`);
  });
});

describe('a link that opens nothing', () => {
  // The id of the request aside, no answer may tell one reason from another.
  const answerTo = async (key: string) => {
    const { status, body, headers } = await open(key);
    const { requestId, ...error } = (body as { error: Record<string, unknown> }).error;
    expect(requestId).toBe(headers['x-request-id']);
    const { 'x-request-id': _id, date: _date, etag: _etag, ...rest } = headers;
    return { status, error, rest };
  };

  it('is answered the same for every reason', async () => {
    const never = await answerTo('A'.repeat(43));
    expect(never.status).toBe(404);

    const [old, ended] = [await made(), await made()];
    await asMe('delete');
    const last = await made();
    // Straight to the row, past the step that deletes the link: the read checks for itself.
    const setPerson = (status: 'active' | 'deactivated', deactivatedAt: Date | null) =>
      t.db
        .update(schema.users)
        .set({ status, deactivatedAt })
        .where(eq(schema.users.id, me.userId));
    const setClosed = (closedAt: Date | null) =>
      t.db.update(schema.organisations).set({ closedAt }).where(eq(schema.organisations.id, org));
    await setPerson('deactivated', new Date());
    const deactivated = await answerTo(last);
    await setPerson('active', null);
    await setClosed(new Date());
    const closed = await answerTo(last);
    await setClosed(null);
    const others = [old, ended, 'x', '%20', 'A'.repeat(5000), `${last}.ics`, `${last}A`];
    const answers = await Promise.all(others.map(answerTo));
    for (const answer of [deactivated, closed, ...answers]) {
      expect(answer).toEqual(never);
    }
    expect((await open(last)).status).toBe(200);
  });
});

describe('a calendar that is asked for too often', () => {
  const refusedAs = async (key: string) => {
    const res = await open(key);
    expect(res.status).toBe(429);
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    // An app that took this for a calendar would empty the person's own.
    expect(res.headers['content-type']).toMatch(/^application\/json/);
    expect(res.text).not.toContain('VCALENDAR');
  };

  it('is refused by its link, without a file', async () => {
    const key = await made();
    for (let read = 0; read < 60; read += 1) {
      expect((await open(key)).status).toBe(200);
    }
    await refusedAs(key);
    expect((await open(await made())).status).toBe(200);
  });

  it('still opens for somebody at an address that tried 300 links that open nothing', async () => {
    const key = await made();
    for (let guess = 0; guess < 300; guess += 1) {
      expect((await open(`guess-${guess}`)).status).toBe(404);
    }
    await refusedAs('one-more');
    expect((await open(key)).status).toBe(200);
    // The link that opened gives the address no new tries.
    await refusedAs('and-another');
  }, 60_000);
});
