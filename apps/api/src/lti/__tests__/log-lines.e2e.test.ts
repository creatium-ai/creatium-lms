import { schema } from '@open-lms/db';
import { lti } from '@open-lms/standards';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  launchedLearner,
  openToolWorld,
  startedLearner,
  type ToolWorld,
} from './launched-learner.js';

type Line = Record<string, unknown>;

let w: ToolWorld;

beforeAll(async () => {
  w = await openToolWorld();
});

afterAll(async () => {
  await w.close();
});

/** The lines of launches and scores that `act` writes, without what every line has. */
async function linesOf(act: () => PromiseLike<unknown>): Promise<Line[]> {
  const before = w.logLines().length;
  await act();
  return w
    .logLines()
    .slice(before)
    .filter(({ msg }) => /^lti (tool|score)/.test(msg as string))
    .map(({ time: _time, service: _service, reqId, level, ...line }) => {
      expect([level, reqId]).toEqual([30, expect.any(String)]);
      return line;
    });
}

const score = (subject: string, overrides: object = {}) => ({
  userId: subject,
  scoreGiven: 8,
  scoreMaximum: 10,
  comment: 'Well done, Ada',
  activityProgress: 'InProgress',
  gradingProgress: 'FullyGraded',
  timestamp: new Date().toISOString(),
  ...overrides,
});

async function scorer() {
  const learner = await launchedLearner(w);
  const { clientId, toolId, lineItem, subject } = learner;
  const tokenFor = async (scope?: string) => {
    const res = await w.tool.askToken(await w.tool.assertion(clientId), scope);
    return (res.body as { access_token: string }).access_token;
  };
  const lineItemId = lineItem.split('/').at(-1);
  const ids = { toolId, organisationId: w.org, lineItemId };
  return { ...learner, tokenFor, token: await tokenFor(), ids, about: { ...ids, subject } };
}

describe('what a launch writes in the log', () => {
  it('is one line once the tool is told who came, with ids only', async () => {
    const { login, clientId: _clientId, learner, ...ids } = await startedLearner(w);
    expect(await linesOf(() => w.tool.authenticate(login).sent)).toEqual([
      { msg: 'lti tool launched', organisationId: w.org, userId: learner.id, ...ids },
    ]);
    expect(await linesOf(() => w.tool.authenticate(login).sent)).toEqual([]);
  });
});

describe('what a score writes in the log', () => {
  it('is one line for a score that is taken, without the score', async () => {
    const { token, lineItem, subject, about } = await scorer();
    const post = () => w.tool.postScore(token, lineItem, score(subject));
    expect(await linesOf(post)).toEqual([{ msg: 'lti score taken', ...about }]);
  });

  it('says that an older one was left aside', async () => {
    const { token, lineItem, subject, about } = await scorer();
    const sent = score(subject);
    await w.tool.postScore(token, lineItem, sent);
    expect(await linesOf(() => w.tool.postScore(token, lineItem, sent))).toEqual([
      { msg: 'lti score ignored', reason: 'stale', ...about },
    ]);
  });

  it('says why one was refused, and never repeats a name the tool made up', async () => {
    const { token, lineItem, subject, ids } = await scorer();
    const cases: [object, string][] = [
      [score('ada@example.test'), 'unknown_person'],
      [score(subject, { timestamp: '2999-01-01T00:00:00Z' }), 'in_the_future'],
      [score(subject, { scoreGiven: 'ada@example.test' }), 'not_a_score'],
    ];
    for (const [body, reason] of cases) {
      expect(await linesOf(() => w.tool.postScore(token, lineItem, body))).toEqual([
        { msg: 'lti score refused', reason, ...ids },
      ]);
    }
  });

  it('names the person of a score for someone who is no longer enrolled', async () => {
    const { token, lineItem, subject, courseId, about } = await scorer();
    await w.db
      .update(schema.enrolments)
      .set({ removedAt: new Date() })
      .where(eq(schema.enrolments.courseId, courseId));
    expect(await linesOf(() => w.tool.postScore(token, lineItem, score(subject)))).toEqual([
      { msg: 'lti score refused', reason: 'not_enrolled', ...about },
    ]);
  });

  it('says so when the token, the kind of body or the address is wrong', async () => {
    const { token, tokenFor, lineItem, subject, ids } = await scorer();
    const reading = await tokenFor(lti.AGS_SCOPES.lineItemReadOnly);
    const refused = { msg: 'lti score refused' };
    const post = (bearer: string, address = lineItem) =>
      linesOf(() => w.tool.postScore(bearer, address, score(subject)));
    expect(await post('no-such-token')).toEqual([
      { ...refused, reason: 'invalid_token', lineItemId: ids.lineItemId },
    ]);
    expect(await post(reading)).toEqual([{ ...refused, reason: 'insufficient_scope', ...ids }]);
    const { lineItemId: _lineItemId, ...tool } = ids;
    expect(await post(token, lineItem.replace(/[^/]+$/, 'ada@example.test'))).toEqual([
      { ...refused, reason: 'no_line_item', ...tool },
    ]);
    const plain = () =>
      w.tool
        .raw()
        .post(`${new URL(lineItem).pathname}/scores`)
        .set('Authorization', `Bearer ${token}`)
        .send(score(subject));
    expect(await linesOf(plain)).toEqual([{ ...refused, reason: 'wrong_media_type', ...ids }]);
  });

  it('is nothing for a request that only reads', async () => {
    const { token, lineItem } = await scorer();
    const read = () =>
      w.tool.raw().get(new URL(lineItem).pathname).set('Authorization', `Bearer ${token}`);
    expect(await linesOf(read)).toEqual([]);
  });
});
