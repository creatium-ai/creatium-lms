import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CourseSessions, ErrorBody, MySessions, SessionPeople } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  seedCourse,
  seedItem,
  seedModule,
  seedSessionDate,
  seedUnit,
  SESSION_ITEM,
} from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';
import { type Fetch } from '../../lti/tool-fetch.js';
import { hasMeetingRoom } from '../../modules/meetings/settings.js';
import { secretBox } from '../../modules/secrets/secret-box.js';

const EMPTY = { kind: null, contentUrl: null, completionRule: null, hasModules: true };
const SECRET = 'made-up-secret-0001';
const ADDRESS = 'https://meet.example.test/bigbluebutton';
const MADE = '<response><returncode>SUCCESS</returncode><createTime>17</createTime></response>';
const send = vi.fn<Fetch>();
const box = secretBox(randomBytes(32));
let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld({
    meetings: { status: 'ready', box, fetch: send },
  });
  author = await w.actor(['author']);
  const admin = await w.actor(['it_admin']);
  await admin.call('put', '/admin/meeting-server', { address: ADDRESS, secret: SECRET });
});
afterAll(() => w.close());
beforeEach(() => {
  send.mockReset();
  send.mockImplementation(async () => new Response(MADE));
});

const codeOf = (res: { status: number; body: unknown }) => [
  res.status,
  ErrorBody.parse(res.body).error.code,
];
const joinOf = (res: { body: unknown }) => new URL((res.body as { url: string }).url);

/** A date in the room that began an hour ago, unless said otherwise. */
async function dateIn(inHours = -1) {
  const courseId = await seedCourse(w.db, w.org, EMPTY);
  const module = await seedModule(w.db, { organisationId: w.org, courseId });
  const itemId = await seedItem(w.db, module, 0, SESSION_ITEM);
  const dateId = await seedSessionDate(w.db, {
    organisationId: w.org,
    itemId,
    inHours,
    place: null,
    inMeetingRoom: true,
  });
  const date = `/courses/${courseId}/session-dates/${dateId}`;
  return { courseId, itemId, dateId, date };
}
type OnDate = Awaited<ReturnType<typeof dateIn>>;

/** Someone in the course who opened the lesson, with a place on the date or without. */
async function learnerOn({ courseId, itemId, dateId }: OnDate, state?: 'going' | 'waiting') {
  const who = await w.actor();
  const [{ id: enrolmentId }] = await w.db
    .insert(schema.enrolments)
    .values({ organisationId: w.org, userId: who.id, courseId })
    .returning();
  await who.call('post', `/me/courses/${courseId}/items/${itemId}/launch`);
  const [attempt] = await w.db
    .select()
    .from(schema.attempts)
    .where(and(eq(schema.attempts.enrolmentId, enrolmentId), eq(schema.attempts.itemId, itemId)));
  if (state) {
    const values = { organisationId: w.org, dateId, attemptId: attempt.id, state };
    await w.db.insert(schema.sessionSignUps).values(values);
  }
  const path = `/me/attempts/${attempt.id}/sessions`;
  return { who, path, join: () => who.call('post', `${path}/${dateId}/join`) };
}

describe('a learner with a place', () => {
  it('goes in as a viewer, by name only, and is offered as someone who joined', async () => {
    const date = await dateIn();
    const mine = await learnerOn(date, 'going');
    await w.db
      .update(schema.users)
      .set({ displayName: 'Ada\n\u202eExample' })
      .where(eq(schema.users.id, mine.who.id));
    const joined = await mine.join();
    expect([joined.status, joined.headers['cache-control']]).toEqual([200, 'private, no-store']);
    const asked = Object.fromEntries(joinOf(joined).searchParams);
    expect(asked).toMatchObject({ fullName: 'Ada  Example', role: 'VIEWER' });
    const [{ email }] = await w.db
      .select()
      .from(schema.users)
      .where(eq(schema.users.id, mine.who.id));
    const said = `${decodeURIComponent(joinOf(joined).href)}${String(send.mock.calls[0][0])}`;
    for (const secret of [email, mine.who.id, SECRET]) {
      expect(said).not.toContain(secret);
    }
    const trainer = await w.actor(['manager']);
    const people = SessionPeople.parse((await trainer.call('get', `${date.date}/people`)).body);
    expect(people.items).toMatchObject([{ joined: true, mark: null }]);
  });

  it('goes in with no name rather than with an email', async () => {
    const mine = await learnerOn(await dateIn(), 'going');
    await w.db
      .update(schema.users)
      .set({ displayName: null })
      .where(eq(schema.users.id, mine.who.id));
    expect(joinOf(await mine.join()).searchParams.get('fullName')).toBe('Participant');
  });

  it('sees that it is in the room, and nobody gets an address from a list or a calendar', async () => {
    const date = await dateIn(2);
    const mine = await learnerOn(date, 'going');
    const other = await learnerOn(date);
    const seen = async ({ who, path }: typeof mine) =>
      MySessions.parse((await who.call('get', path)).body).dates[0];
    expect(await seen(mine)).toMatchObject({ online: true, link: null, meetingRoom: true });
    expect(await seen(other)).toMatchObject({ online: true, link: null });
    expect(await seen(other)).not.toHaveProperty('meetingRoom');
    const file = await mine.who.call('get', `${mine.path}/${date.dateId}/calendar`);
    expect(file.text).toContain('LOCATION:Online');
    expect(file.text).not.toMatch(/https?:|meet\.example/);
  });
});

describe('nobody goes in', () => {
  it('without a place, while they wait, or too early', async () => {
    const date = await dateIn();
    expect(codeOf(await (await learnerOn(date)).join())).toEqual([404, 'not_found']);
    expect(codeOf(await (await learnerOn(date, 'waiting')).join())).toEqual([404, 'not_found']);
    const early = await learnerOn(await dateIn(2), 'going');
    expect(codeOf(await early.join())).toEqual([409, 'conflict']);
    expect(send).not.toHaveBeenCalled();
  });

  it('when the place is given up while the server answers', async () => {
    const date = await dateIn();
    const mine = await learnerOn(date, 'going');
    send.mockImplementation(async () => {
      await w.db.delete(schema.sessionSignUps).where(eq(schema.sessionSignUps.dateId, date.dateId));
      return new Response(MADE);
    });
    expect(codeOf(await mine.join())).toEqual([404, 'not_found']);
  });

  it('when the server does not answer, which is not written down as joined', async () => {
    const date = await dateIn();
    const mine = await learnerOn(date, 'going');
    send.mockRejectedValue(new Error(`no way to ${ADDRESS}`));
    expect(codeOf(await mine.join())).toEqual([502, 'provider_unavailable']);
    const [signUp] = await w.db
      .select()
      .from(schema.sessionSignUps)
      .where(eq(schema.sessionSignUps.dateId, date.dateId));
    expect(signUp.joinedAt).toBeNull();
    const lines = w.logLines().filter(({ msg }) => msg === 'meeting room not opened');
    expect(lines.length).toBeGreaterThan(0);
    expect(JSON.stringify(lines)).not.toContain('example.test');
  });

  it('from another company, which has a server of its own or none', async () => {
    const date = await dateIn();
    const mine = await learnerOn(date, 'going');
    const stranger = await w.actor(['it_admin', 'author', 'manager'], w.otherOrg);
    const answers = [
      await stranger.call('post', `${mine.path}/${date.dateId}/join`),
      await stranger.call('post', `${date.date}/join`),
    ];
    expect(answers.map(codeOf)).toEqual(answers.map(() => [404, 'not_found']));
    expect(send).not.toHaveBeenCalled();
  });

  it('more than ten times a minute', async () => {
    const mine = await learnerOn(await dateIn(), 'going');
    const answers: number[] = [];
    for (let i = 0; i < 11; i += 1) {
      answers.push((await mine.join()).status);
    }
    expect(answers).toEqual([...Array<number>(10).fill(200), 429]);
  });
});

describe('whoever leads', () => {
  it('moderates: who may mark the people on this date', async () => {
    const date = await dateIn();
    const { who } = await learnerOn(date, 'going');
    const roleOf = async (by: Actor) =>
      joinOf(await by.call('post', `${date.date}/join`)).searchParams.get('role');
    for (const roles of [['admin'], ['manager'], ['author', 'manager']] as const) {
      expect(await roleOf(await w.actor([...roles]))).toBe('MODERATOR');
    }

    const unit = { organisationId: w.org };
    const [theirs, others] = [await seedUnit(w.db, w.org), await seedUnit(w.db, w.org)];
    await w.db.insert(schema.orgUnitMembers).values({ ...unit, orgUnitId: theirs, userId: who.id });
    const leadOf = async (orgUnitId: string) => {
      const lead = await w.actor();
      const role = { ...unit, userId: lead.id, orgUnitId, role: 'manager' as const };
      await w.db.insert(schema.roleAssignments).values(role);
      return lead;
    };
    expect(await roleOf(await leadOf(theirs))).toBe('MODERATOR');
    const stranger = await leadOf(others);
    expect(codeOf(await stranger.call('post', `${date.date}/join`))).toEqual([404, 'not_found']);
  });

  it('is never a learner, an auditor, or someone who only plans the dates', async () => {
    const date = await dateIn();
    const { who } = await learnerOn(date, 'going');
    const auditors = [await w.actor(['auditor']), await w.actor(['author', 'auditor'])];
    for (const by of [who, author, ...auditors]) {
      expect(codeOf(await by.call('post', `${date.date}/join`))).toEqual([403, 'forbidden']);
    }
    expect(send).not.toHaveBeenCalled();
  });

  it('is not named to someone who only plans: they get the numbers', async () => {
    const date = await dateIn();
    await (await learnerOn(date, 'going')).join();
    expect(codeOf(await author.call('get', `${date.date}/people`))).toEqual([403, 'forbidden']);
    const res = await author.call('get', `/courses/${date.courseId}/sessions`);
    const { lessons, canMark, canSeePeople } = CourseSessions.parse(res.body);
    expect([canMark, canSeePeople]).toEqual([false, false]);
    expect(lessons[0].past).toMatchObject([{ id: date.dateId, going: 1, meetingRoom: true }]);
    expect(JSON.stringify(res.body)).not.toContain('joined');
  });

  it('is offered the room only where it can be opened', async () => {
    const offered = (over: object, org = w.org) =>
      hasMeetingRoom(w.db, { status: 'ready', box, fetch: send, ...over }, org);
    expect(await offered({})).toBe(true);
    expect(await offered({}, w.otherOrg)).toBe(false);
    for (const status of ['internal_only', 'no_install_key', 'bad_install_key']) {
      expect(await offered({ status })).toBe(false);
    }
    expect(await offered({ box: undefined })).toBe(false);
    // The install key is another one, so the saved secret is lost.
    expect(await offered({ box: secretBox(randomBytes(32)) })).toBe(false);
  });

  it('plans a date in the room only in a company with a meeting server', async () => {
    const { courseId, itemId } = await dateIn();
    const sent = {
      startsAt: '2090-05-04T08:00:00.000Z',
      endsAt: '2090-05-04T10:00:00.000Z',
      timeZone: 'Europe/Berlin',
      ...{ place: null, link: null, places: null, leader: null, meetingRoom: true },
    };
    const path = `/courses/${courseId}/sessions`;
    const id = randomUUID();
    expect((await author.call('post', `${path}/${itemId}/dates`, { id, ...sent })).status).toBe(
      200,
    );
    const list = async () => CourseSessions.parse((await author.call('get', path)).body);
    const planned = async () => (await list()).lessons[0].coming.find((date) => date.id === id);
    expect((await list()).hasMeetingRoom).toBe(true);
    expect(await planned()).toMatchObject({ link: null, meetingRoom: true });
    // A page from before the room gives a link and says nothing of the room.
    const { meetingRoom: _, ...old } = { ...sent, revision: 0, link: 'https://x.example.test/' };
    await author.call('put', `/courses/${courseId}/session-dates/${id}`, old);
    expect(await planned()).toMatchObject({ link: old.link });
    expect(await planned()).not.toHaveProperty('meetingRoom');
  });
});
