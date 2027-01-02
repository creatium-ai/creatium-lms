import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, ItemLaunchResponse, MyOutline } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { type cmi5 } from '@open-lms/standards';
import { changedIn, everyRow } from '../../../__tests__/every-row.js';
import { type Actor } from '../../../__tests__/world.js';
import { newCourse, type PlayerWorld, SETTINGS } from '../../../scorm/__tests__/player-world.js';
import { askPreview, openPreviewWorld } from '../../../scorm/preview/__tests__/preview-world.js';
import {
  askToken,
  type Au,
  type AuSpec,
  cmi5Zip,
  COMPLETED,
  courseXml,
  type Opened,
  openedOf,
  seat,
  start,
  startOn,
  TIMED,
  uploadCmi5,
} from '../../__tests__/cmi5-world.js';

const STATE = 'activities/state';
const PROFILE = 'agents/profile';
const asText = { 'content-type': 'text/plain' };

let w: PlayerWorld;
beforeAll(async () => {
  w = await openPreviewWorld();
});
afterAll(() => w.close());

/** A course with a cmi5 package that nobody has and that is not published. */
async function draft(au: AuSpec = {}): Promise<string> {
  const courseId = await newCourse(w);
  await uploadCmi5(w, courseId, cmi5Zip(courseXml(au)));
  return courseId;
}
const preview = async (courseId: string, as?: Actor): Promise<Opened> => {
  const res = await askPreview(w, courseId, { as });
  return openedOf(ItemLaunchResponse.parse(res.body));
};
const load = (url: string) => {
  const { pathname, search } = new URL(url);
  return request(w.content).get(`${pathname}${search}`);
};
const codeOf = ({ body }: { body: unknown }) => ErrorBody.parse(body).error.code;

describe('a cmi5 lesson in the preview', () => {
  it('plays to its end and writes nothing', async () => {
    const courseId = await draft();
    const before = await everyRow(w);

    const opened = await preview(courseId);
    const file = await load(opened.url.href);
    const au = await startOn(w, opened);
    const said = [au.says('initialized'), au.sawPage(), au.says('completed', COMPLETED)];
    const posted = await au.post(...said);
    const { id, ...last } = au.says('terminated', TIMED);
    const put = await au.send('put', 'statements', { query: { statementId: id }, body: last });
    const query = au.state('bookmark');
    const kept = await au.send('put', STATE, { query, body: 'page 3', headers: asText });

    expect(file.text).toBe('<html><body>Ladders</body></html>');
    expect(file.headers['content-security-policy']).toContain(SETTINGS.webOrigin);
    expect([posted.status, posted.body]).toEqual([200, said.map((one) => one.id)]);
    expect([put.status, kept.status]).toEqual([204, 204]);
    expect(changedIn(before, await everyRow(w))).toEqual([]);
  });

  it.each([
    { url: 'index.html', onOtherSite: undefined },
    { url: 'https://content.example.test/ladders', onOtherSite: true },
  ])('says before it opens whether $url is on another site', async ({ url, onOtherSite }) => {
    const courseId = await draft({ url });
    const seen = await w.author.call('get', `/courses/${courseId}/preview/outline`);
    const [lesson] = MyOutline.parse(seen.body).modules[0].items;
    const opened = await preview(courseId);

    expect(lesson.onOtherSite).toBe(onOtherSite);
    expect(opened.url.href.startsWith(url)).toBe(onOtherSite === true);
  });

  // Without this the test above could pass because the comparison sees nothing.
  it('would be found writing: a real launch of the same package changes these tables', async () => {
    const at = await seat(w);
    const before = await everyRow(w);

    const au = await start(w, at);
    await au.post(au.says('initialized'), au.says('completed', COMPLETED));
    await au.send('put', STATE, { query: au.state('bookmark'), body: 'page 3', headers: asText });

    expect(changedIn(before, await everyRow(w))).toEqual([
      'attempts',
      'cmi5_launches',
      'cmi5_registrations',
      'enrolments',
      'learner_activity',
      'learning_events',
      'xapi_documents',
      'xapi_statements',
    ]);
  });

  it('is told what a learner’s first launch is told', async () => {
    const attributes = 'moveOn="CompletedAndPassed" masteryScore="0.8"';
    const more = '<launchParameters>theme=dark</launchParameters>';
    const at = await seat(w, { attributes, more });
    const dataOf = async (au: Au) => {
      const read = await au.send('get', STATE, { query: au.state('LMS.LaunchData') });
      expect(read.headers.etag).toMatch(/^"[0-9a-f]{40}"$/);
      expect(read.headers).toHaveProperty('last-modified');
      const { contextTemplate, ...data } = read.body as cmi5.Cmi5LaunchDataDocument;
      return { ...data, grouping: contextTemplate.contextActivities.grouping };
    };

    const seen = await dataOf(await startOn(w, await preview(at.courseId)));

    expect(seen).toMatchObject({ launchMode: 'Normal', launchParameters: 'theme=dark' });
    expect(seen).toEqual(await dataOf(await start(w, at)));
  });

  it('finds no bookmark, no preferences and no statement, as nothing is kept', async () => {
    const au = await startOn(w, await preview(await draft()));
    const bookmark = au.state('bookmark');
    await au.send('put', STATE, { query: bookmark, body: 'page 3', headers: asText });
    const said = au.says('initialized');
    await au.post(said);

    const names = await au.send('get', STATE, { query: au.state() });
    const profiles = await au.send('get', PROFILE, { query: au.profile() });

    expect((await au.send('get', STATE, { query: bookmark })).status).toBe(404);
    expect((await au.send('delete', STATE, { query: bookmark })).status).toBe(204);
    const preferences = { query: au.profile('cmi5LearnerPreferences') };
    expect((await au.send('get', PROFILE, preferences)).status).toBe(404);
    expect([names.body, profiles.body]).toEqual([['LMS.LaunchData'], []]);
    const query = { statementId: said.id };
    expect((await au.send('get', 'statements', { query })).status).toBe(404);
  });

  it('shows what is wrong with a package, as a learner’s launch would', async () => {
    const au = await startOn(w, await preview(await draft()));
    const { verb: _verb, ...wrong } = au.says('initialized');
    const query = au.state('LMS.LaunchData');

    expect((await au.send('post', 'statements', { body: [wrong] })).status).toBe(400);
    expect((await au.send('put', STATE, { query, body: {} })).status).toBe(403);
    const headers = { authorization: '' };
    expect((await au.send('get', STATE, { query, headers })).status).toBe(401);
    const other = { ...au.state('bookmark'), activityId: 'https://example.org/other' };
    expect((await au.send('get', STATE, { query: other })).status).toBe(403);
  });

  it('refuses a write that a learner’s first launch refuses, and takes the others', async () => {
    const at = await seat(w);
    const wrong = { languagePreference: 'en', audioPreference: 'loud' };
    const right = { ...wrong, audioPreference: 'off' };
    const seen = { 'if-match': `"${'0'.repeat(40)}"` };
    const isNew = { 'if-none-match': '*' };
    const answersTo = async (au: Au) => {
      const preferences = au.profile('cmi5LearnerPreferences');
      const query = au.state('bookmark');
      const writes = [
        au.send('put', PROFILE, { query: preferences, body: wrong }),
        au.send('post', PROFILE, { query: preferences, body: { audioPreference: 'on' } }),
        au.send('put', STATE, { query, body: {}, headers: seen }),
        au.send('post', STATE, { query, body: {}, headers: seen }),
        au.send('delete', STATE, { query, headers: seen }),
        au.send('put', STATE, { query: au.state('LMS.LaunchData'), body: {}, headers: isNew }),
        au.send('delete', STATE, { query: au.state('LMS.LaunchData') }),
        au.send('delete', STATE, { query }),
        au.send('post', STATE, { query: au.state('text'), body: 'page 3', headers: asText }),
        au.send('put', STATE, { query, body: {}, headers: isNew }),
        au.send('put', PROFILE, { query: preferences, body: right }),
      ];
      const answers = [];
      for (const write of writes) {
        const { status, body } = await write;
        answers.push(status === 204 ? status : [status, codeOf({ body })]);
      }
      return answers;
    };
    const before = await everyRow(w);
    const inPreview = await answersTo(await startOn(w, await preview(at.courseId)));

    expect(changedIn(before, await everyRow(w))).toEqual([]);
    expect(inPreview).toEqual([
      ...[400, 400].map((status) => [status, 'validation_failed']),
      ...[412, 412, 412].map((status) => [status, 'precondition_failed']),
      ...[403, 403].map((status) => [status, 'forbidden']),
      ...[204, 204, 204, 204],
    ]);
    expect(inPreview).toEqual(await answersTo(await start(w, at)));
  });

  it('tells content on a site of its own where its records go, and not where files are', async () => {
    const opened = await preview(await draft({ url: 'https://elsewhere.example.org/lesson' }));
    expect(opened.url.origin).toBe('https://elsewhere.example.org');
    const records = new URL(opened.named('endpoint')).pathname.replace(/xapi\/$/, '');

    expect((await askToken(w, opened)).body).toHaveProperty('auth-token');
    expect((await request(w.content).get(`${records}cmi5/index.html`)).status).toBe(404);
    expect((await request(w.content).post(`${records}session`)).status).toBe(404);
  });

  it('never logs its addresses', async () => {
    const opened = await preview(await draft());
    await load(opened.url.href);
    const au = await startOn(w, opened);
    await au.post(au.says('initialized'));
    const lines = JSON.stringify([w.contentLog, w.logLines()]);
    for (const address of [opened.url.href, opened.named('fetch')]) {
      const secret = new URL(address).pathname.split('/')[2];
      expect(secret.length).toBeGreaterThan(100);
      expect(lines).not.toContain(secret);
    }
    expect(lines).toContain('POST cmi5 preview');
  });
});

describe('the addresses of a preview and those of a launch', () => {
  it('do not open each other’s files, token or records', async () => {
    const at = await seat(w);
    const seen = (await preview(at.courseId)).url;
    const real = (await start(w, at)).opened.url;
    const passOf = (url: URL) => url.pathname.split('/')[2];
    const playOf = (url: URL) => url.pathname.split('/')[3];
    const ask = async (method: 'get' | 'post', path: string) =>
      (await request(w.content)[method](path)).status;
    const before = await everyRow(w);

    // A preview's on the routes of a launch.
    expect(await ask('get', `/cmi5/play/${passOf(seen)}/index.html`)).toBe(404);
    const fetched = await request(w.content).post(`/cmi5/fetch/${passOf(seen)}`);
    expect(fetched.body).toHaveProperty('error-code');
    // A launch's on the routes of a preview.
    expect(await ask('get', `/p/${playOf(real)}/cmi5/index.html`)).toBe(404);
    const key = new URL(real.searchParams.get('fetch') ?? '').pathname.split('/').at(-1);
    for (const secret of [key, playOf(real)]) {
      const answer = await request(w.content).post(`/p/${secret}/fetch`);
      expect(answer.body).toHaveProperty('error-code');
    }
    expect(changedIn(before, await everyRow(w))).toEqual([]);
  });

  it('do not take each other’s token', async () => {
    const at = await seat(w);
    const seen = await startOn(w, await preview(at.courseId));
    const real = await start(w, at);
    const tokenOf = async (opened: Opened) =>
      ((await askToken(w, opened)).body as Record<string, string>)['auth-token'];
    const query = real.state('LMS.LaunchData');
    const using = (token: string) => ({ query, headers: { authorization: `Basic ${token}` } });

    expect((await real.send('get', STATE, using(await tokenOf(seen.opened)))).status).toBe(401);
    const other = Buffer.from(`${real.opened.launchId}:other`).toString('base64');
    expect((await seen.send('get', STATE, using(other))).status).toBe(401);
  });

  it('of a SCORM lesson do nothing here, and those of cmi5 nothing there', async () => {
    const { url } = await preview(await draft());
    const pass = url.pathname.split('/')[2];
    expect((await request(w.content).get(`/p/${pass}/`)).status).toBe(404);
    expect((await request(w.content).get(`/p/${pass}/f/index.html`)).status).toBe(404);
  });
});

it('is over at once when the right to change courses is taken away', async () => {
  const former = await w.actor(['author']);
  await former.call('get', '/me');
  const opened = await preview(await draft(), former);
  const au = await startOn(w, opened);
  const query = au.state('bookmark');
  expect((await au.send('put', STATE, { query, body: 'x', headers: asText })).status).toBe(204);

  const { roleAssignments } = schema;
  await w.db.delete(roleAssignments).where(eq(roleAssignments.userId, former.id));

  expect((await load(opened.url.href)).status).toBe(404);
  expect((await askToken(w, opened)).body).toMatchObject({ 'error-code': '1' });
  const refused = await au.send('put', STATE, { query, body: 'x', headers: asText });
  expect([refused.status, codeOf(refused)]).toEqual([401, 'unauthenticated']);
});

it('keeps the author’s active learner bookmark and result separate from preview', async () => {
  const courseId = await draft({ attributes: 'moveOn="CompletedAndPassed"' });
  expect((await w.author.call('post', `/courses/${courseId}/publish`)).status).toBe(200);
  const learner = w.author;
  await w.db.insert(schema.enrolments).values({
    organisationId: w.org,
    userId: learner.id,
    courseId,
  });
  const manager = await w.actor(['admin']);
  const progress = async () => {
    const outline = await learner.call('get', `/me/courses/${courseId}/outline`);
    const report = await manager.call('get', `/progress/courses/${courseId}/learners`);
    expect([outline.status, report.status]).toEqual([200, 200]);
    const { state, attempt, itemCounts, completedAt } = MyOutline.parse(outline.body);
    return { state, attempt, itemCounts, completedAt, rows: report.body.items };
  };
  const active = await start(w, { courseId, learner });
  expect((await active.post(active.says('initialized'))).status).toBe(200);
  const bookmark = (au: Au) => ({ query: au.state('bookmark'), headers: asText });
  const save = (au: Au, body: string) => au.send('put', STATE, { ...bookmark(au), body });
  const read = (au: Au) => au.send('get', STATE, bookmark(au));
  expect((await save(active, 'Learner page 3')).status).toBe(204);
  const before = await progress();
  expect(before).toMatchObject({ state: 'in_progress', completedAt: null });
  expect(before.rows).toMatchObject([{ userId: learner.id, completedAt: null, scores: [] }]);
  const rows = await everyRow(w);

  const showing = await startOn(w, await preview(courseId));
  expect(showing.opened.attemptId).not.toBe(active.opened.attemptId);
  expect((await read(showing)).status).toBe(404);
  expect((await save(showing, 'Preview page 7')).status).toBe(204);
  const finish = (au: Au, scaled: number) =>
    au.post(
      au.says('completed', COMPLETED),
      au.says('passed', { ...TIMED, success: true, score: { scaled } }),
      au.says('terminated', TIMED),
    );
  expect((await showing.post(showing.says('initialized'))).status).toBe(200);
  expect((await finish(showing, 0.99)).status).toBe(200);
  expect((await read(await startOn(w, await preview(courseId)))).status).toBe(404);

  const learnerState = await read(active);
  expect(learnerState.status).toBe(200);
  expect(learnerState.text).toBe('Learner page 3');
  const afterPreview = await everyRow(w);
  expect(changedIn(rows, afterPreview)).toEqual([]);
  expect(await progress()).toEqual(before);
  expect(changedIn(afterPreview, await everyRow(w))).toEqual([]);

  const finished = await finish(active, 0.91);
  expect(finished.status, finished.status === 400 ? codeOf(finished) : undefined).toBe(200);
  const after = await progress();
  expect(after.rows).toMatchObject([
    {
      userId: learner.id,
      completedAt: expect.any(String),
      scores: [{ scaled: 0.91, final: true }],
    },
  ]);
});
