import { schema } from '@open-lms/db';
import { seedPerson } from '@open-lms/db/testing';
import { lti } from '@open-lms/standards';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LMS } from '../../__tests__/lti-tool.js';
import { launchedLearner, openToolWorld, type ToolWorld } from './launched-learner.js';

interface Member {
  user_id: string;
  roles: string[];
  name?: string;
  email?: string;
}

let w: ToolWorld;
beforeAll(async () => {
  w = await openToolWorld({ installMode: 'connected' });
});
afterAll(() => w.close());

const askFor = async (world: ToolWorld, clientId: string, scope: string = lti.ROSTER_SCOPE) =>
  world.tool.askToken(await world.tool.assertion(clientId), scope);

/** A tool that one learner opened, its token, and the address its launch named. */
async function reader(roster: string) {
  const learner = await launchedLearner(w, { roster });
  const token = ((await askFor(w, learner.clientId)).body as { access_token: string }).access_token;
  const claim = learner.claims[lti.CLAIMS.roster] as { context_memberships_url: string };
  return { ...learner, token, url: claim.context_memberships_url };
}

/** As a tool asks: the address as it was given. */
async function read(url: string, token: string) {
  const path = url.slice(LMS.length);
  const res = await w.tool.raw().get(path).set('Authorization', `Bearer ${token}`);
  const next = /^<([^>]+)>; rel="next"$/.exec(res.headers.link ?? '')?.[1];
  return { res, next, members: (JSON.parse(res.text) as { members: Member[] }).members };
}

async function enrol(courseId: string, displayName: string) {
  const person = { status: 'active', displayName, email: `${crypto.randomUUID()}@example.test` };
  const userId = await seedPerson(w.db, w.org, person as Parameters<typeof seedPerson>[2]);
  await w.db.insert(schema.enrolments).values({ organisationId: w.org, userId, courseId });
  return person.email;
}

describe('a tool an admin has not allowed', () => {
  it('gets no address in its launch and no token for it', async () => {
    const { claims, clientId } = await launchedLearner(w);
    expect(claims).not.toHaveProperty([lti.CLAIMS.roster]);
    const refused = await askFor(w, clientId);
    expect(refused.status).toBe(400);
    expect(refused.body).toMatchObject({ error: 'invalid_scope' });
    const both = await askFor(w, clientId, `${lti.AGS_SCOPES.score} ${lti.ROSTER_SCOPE}`);
    expect(both.body).toMatchObject({ scope: lti.AGS_SCOPES.score });
  });

  it('is refused with the token from before an admin turned it off', async () => {
    const { token, url, toolId } = await reader('names');
    expect((await read(url, token)).res.status).toBe(200);
    const off = { roster: 'off', was: { roster: 'names' } };
    expect((await w.admin.call('patch', `/admin/lti/tools/${toolId}`, off)).status).toBe(200);
    expect((await read(url, token)).res.status).toBe(403);
  });
});

describe('a tool that may read who is in a course', () => {
  it('reads names and no email addresses', async () => {
    const { token, url, courseId, subject } = await reader('names');
    await enrol(courseId, 'Bo Reed');
    const { res, members } = await read(url, token);
    expect(res.headers['content-type']).toContain(lti.MEDIA_TYPES.roster);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(members).toHaveLength(2);
    expect(members.map((member) => member.user_id)).toContain(subject);
    expect(members.map(({ name }) => name)).toContain('Bo Reed');
    expect(members.every(({ roles }) => roles.join() === lti.LEARNER_ROLE)).toBe(true);
    expect(res.text).not.toContain('@');
  });

  it('reads email addresses only with the second choice', async () => {
    const { token, url, courseId } = await reader('emails');
    const email = await enrol(courseId, 'Bo Reed');
    expect((await read(url, token)).members.map((member) => member.email)).toContain(email);
  });

  it('follows the pages, whose addresses name nobody', async () => {
    const { token, url, courseId } = await reader('names');
    await enrol(courseId, 'Bo Reed');
    await enrol(courseId, 'Cy Dale');
    const first = await read(`${url}?limit=2&role=Learner`, token);
    expect(first.next).toContain('role=Learner');
    const last = await read(first.next as string, token);
    expect([first.members.length, last.members.length, last.next]).toEqual([2, 1, undefined]);
    expect(new Set([...first.members, ...last.members].map((m) => m.user_id)).size).toBe(3);
  });

  it('finds no teachers, as it is told of learners only', async () => {
    const { token, url } = await reader('names');
    const { members, next } = await read(`${url}?role=Instructor&limit=1`, token);
    expect([members, next]).toEqual([[], undefined]);
  });

  it('reads no course it is not used in', async () => {
    const mine = await reader('names');
    const other = await reader('names');
    expect((await read(other.url, mine.token)).res.status).toBe(404);
    const nowhere = `${LMS}/lti/contexts/not-a-course/memberships`;
    expect((await read(nowhere, mine.token)).res.status).toBe(404);
  });

  it('needs the scope: a token for scores does not do', async () => {
    const { url, clientId } = await reader('names');
    const scores = await askFor(w, clientId, lti.AGS_SCOPES.score);
    const { access_token: token } = scores.body as { access_token: string };
    expect((await read(url, token)).res.status).toBe(403);
    expect((await read(url, 'made-up')).res.status).toBe(401);
  });

  it('has to wait when it asks far too often', async () => {
    const { token, url } = await reader('names');
    let status = 200;
    for (let asked = 0; asked <= 60 && status === 200; asked += 1) {
      const { res } = await read(`${url}?role=Instructor`, token);
      status = res.status;
    }
    expect(status).toBe(429);
  });

  it('leaves a line with ids only in the log', async () => {
    const { token, url, toolId, courseId } = await reader('emails');
    await read(url, token);
    const line = w
      .logLines()
      .find(({ msg, toolId: of }) => msg === 'lti roster read' && of === toolId);
    expect(line).toMatchObject({ organisationId: w.org, courseId, people: 1 });
  });
});

it('gives no tool anything on an install that sends nothing about people out', async () => {
  const closed = await openToolWorld();
  try {
    const { claims, clientId } = await launchedLearner(closed, { roster: 'emails' });
    expect(claims).not.toHaveProperty([lti.CLAIMS.roster]);
    expect((await askFor(closed, clientId)).status).toBe(400);
  } finally {
    await closed.close();
  }
});
