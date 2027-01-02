import { randomBytes, randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody, ItemLaunchResponse, MyOutline } from '@open-lms/contracts';
import { deleteCourse, schema } from '@open-lms/db';
import { hideItem, unnamed } from '@open-lms/db/testing';
import { changedIn, everyRow } from '../../../__tests__/every-row.js';
import { secretBox } from '../../../modules/secrets/secret-box.js';
import {
  commit,
  openPlayerWorld,
  packageZip,
  play,
  playable,
  type Played,
  type PlayerWorld,
  sessionOf,
  SETTINGS,
  upload,
} from '../../__tests__/player-world.js';
import { manifest2004 } from '../../package/__tests__/packages.js';
import { askPreview, draft, load, openPreviewWorld, preview } from './preview-world.js';

const { roleAssignments, scormPackages } = schema;
const DONE = { 'cmi.core.lesson_status': 'completed', 'cmi.core.score.raw': '90' };

const box = secretBox(randomBytes(32));
let w: PlayerWorld;
beforeAll(async () => {
  w = await openPreviewWorld(SETTINGS, undefined, box);
});
afterAll(() => w.close());

const codeOf = ({ body }: { body: unknown }) => ErrorBody.parse(body).error.code;

/** Everything that a package's page asks for, and what came of each. */
async function statusesOf(world: PlayerWorld, played: Played): Promise<number[]> {
  const page = await load(world, played, '');
  const file = await load(world, played, 'f/index.html');
  const session = await sessionOf(world, played);
  const saved = await commit(world, played, 0, DONE);
  return [page.status, file.status, session.status, saved.status];
}

describe('a SCORM lesson in the preview', () => {
  it.each([
    { version: '1.2', zip: packageZip(), done: DONE },
    {
      version: '2004',
      zip: packageZip([], manifest2004()),
      done: { 'cmi.completion_status': 'completed' },
    },
  ])('of version $version plays to its end and writes nothing', async ({ version, zip, done }) => {
    const courseId = await draft(w, zip);
    const before = await everyRow(w);

    const played = await preview(w, courseId);
    const page = await load(w, played, '');
    const file = await load(w, played, 'f/index.html');
    const session = await sessionOf(w, played);
    const saved = await commit(w, played, 0, done);
    const ended = await commit(w, played, 1, {}, 'finish');

    expect(page.text).toContain(`data-web-origin="${SETTINGS.webOrigin}"`);
    expect(page.headers['content-security-policy']).toContain(
      `frame-ancestors ${SETTINGS.webOrigin}`,
    );
    expect(file.text).toBe('<html><body>Lesson</body></html>');
    expect(session.body).toMatchObject({
      ...{ stored: null, finished: false, launchHref: 'index.html' },
      ...{ settings: { scormVersion: version }, learner: { id: w.author.id } },
      maxStateBytes: SETTINGS.maxStateBytes,
    });
    expect([saved.status, saved.body]).toEqual([
      200,
      { applied: Object.keys(done).length, finished: false, completed: false },
    ]);
    expect(ended.body).toMatchObject({ applied: 1, finished: true });
    expect(changedIn(before, await everyRow(w))).toEqual([]);
  });

  // Without this the test above could pass because the comparison sees nothing.
  it('would be found writing: a real launch of the same package changes these tables', async () => {
    const at = await playable(w);
    const before = await everyRow(w);

    const played = await play(at);
    await sessionOf(w, played);
    await commit(w, played, 0, DONE);

    expect(changedIn(before, await everyRow(w))).toEqual([
      'attempts',
      'enrolments',
      'learner_activity',
      'learning_events',
      'scorm_attempts',
      'scorm_launches',
    ]);
  });

  it('starts from the beginning each time', async () => {
    const played = await preview(w, await draft(w));
    await sessionOf(w, played);
    await commit(w, played, 0, DONE);

    expect((await sessionOf(w, played)).body).toMatchObject({ stored: null, page: 1 });
  });

  it.each([true, false])('may use the microphone as for a learner: %s', async (mayRecord) => {
    const courseId = await draft(w);
    const isIts = eq(scormPackages.courseId, courseId);
    await w.db.update(scormPackages).set({ mayRecord }).where(isIts);

    const { scorm } = ItemLaunchResponse.parse((await askPreview(w, courseId)).body);
    const session = await sessionOf(w, await preview(w, courseId));
    const seen = await w.author.call('get', `/courses/${courseId}/preview/outline`);
    const [lesson] = MyOutline.parse(seen.body).modules[0].items;

    expect(scorm?.mayRecord).toBe(mayRecord);
    expect(session.body).toMatchObject({ mayRecord });
    expect(lesson.atCreatium ?? false).toBe(mayRecord);
  });

  it('says until when it works', async () => {
    const res = await askPreview(w, await draft(w));
    const { scorm, attempt } = ItemLaunchResponse.parse(res.body);
    const lasts = Date.parse(scorm?.expiresAt ?? '') - Date.parse(attempt.lastActivityAt);
    expect(Math.abs(lasts - 2 * 60 * 60 * 1000)).toBeLessThan(1000);
    expect(scorm?.scormVersion).toBe('1.2');
  });

  it('refuses a save that no player sends', async () => {
    const played = await preview(w, await draft(w));
    const res = await commit(w, played, -1, DONE);
    expect([res.status, codeOf(res)]).toEqual([400, 'validation_failed']);
  });

  // A package can cut its text in the middle of a character, and nobody here can mend it.
  it('answers a save with half a character as a learner’s lesson does', async () => {
    const played = await preview(w, await draft(w));
    const res = await commit(w, played, 0, { 'cmi.suspend_data': 'page 3 \ud83d' });
    expect([res.status, res.body]).toMatchObject([200, { applied: 1 }]);
  });

  it('plays the newest package, and goes on with the one it has when another comes', async () => {
    const courseId = await draft(w);
    const older = await preview(w, courseId);
    await upload(w, courseId, packageZip([{ name: 'new.txt', data: 'new' }]));
    const newer = await preview(w, courseId);

    expect((await load(w, older, 'f/index.html')).status).toBe(200);
    expect((await load(w, older, 'f/new.txt')).status).toBe(404);
    expect((await load(w, newer, 'f/new.txt')).text).toBe('new');
  });

  it('never logs its address', async () => {
    const played = await preview(w, await draft(w));
    await statusesOf(w, played);
    const secret = played.path.split('/')[2];
    expect(secret.length).toBeGreaterThan(100);
    expect(JSON.stringify([w.contentLog, w.logLines()])).not.toContain(secret);
  });
});

describe('the address of a preview and that of a launch', () => {
  const under = (path: string, played: Played) => ({ ...played, path });

  it('do not open each other’s package', async () => {
    const at = await playable(w);
    const seen = await preview(w, at.courseId);
    const real = await play(at);
    const before = await everyRow(w);

    const seenAsReal = under(seen.path.replace('/p/', '/s/'), seen);
    const realAsSeen = under(real.path.replace('/s/', '/p/'), real);

    expect(await statusesOf(w, seenAsReal)).toEqual([404, 404, 404, 404]);
    expect(await statusesOf(w, realAsSeen)).toEqual([404, 404, 404, 404]);
    expect(changedIn(before, await everyRow(w))).toEqual([]);
    expect(await statusesOf(w, seen)).toEqual([200, 200, 200, 200]);
    expect(await statusesOf(w, real)).toEqual([200, 200, 200, 200]);
  });

  it('need the slash at the end, or the page would miss its files', async () => {
    const seen = await preview(w, await draft(w));
    expect((await load(w, under(seen.path.slice(0, -1), seen), '')).status).toBe(404);
  });
});

describe('who a preview of a package is for', () => {
  it('nobody without the right to change courses, and nobody of another company', async () => {
    const { courseId, learner } = await playable(w);
    const stranger = await w.actor(['author'], w.otherOrg);

    expect((await askPreview(w, courseId, { as: learner })).status).toBe(403);
    expect((await askPreview(w, courseId, { as: stranger })).status).toBe(404);
  });

  it('is over at once when the right is taken away', async () => {
    const former = await w.actor(['author']);
    await former.call('get', '/me');
    const played = await preview(w, await draft(w), { as: former });
    expect(await statusesOf(w, played)).toEqual([200, 200, 200, 200]);

    await w.db.delete(roleAssignments).where(eq(roleAssignments.userId, former.id));

    expect(await statusesOf(w, played)).toEqual([404, 404, 404, 404]);
  });

  it('is over when its address does not say which launch it is of', async () => {
    const courseId = await draft(w);
    const played = await preview(w, courseId);
    const [organisationId] = played.path.split('/')[2].split('.');
    const ids = { userId: w.author.id, courseId, itemId: courseId, packageId: randomUUID() };
    const { sealedKey, sealedWith } = box.seal(
      JSON.stringify({ ...ids, endsAt: Date.now() + 60_000 }),
      { organisationId, provider: 'scorm', secretFor: 'course-preview' },
    );
    const path = `/p/${[organisationId, sealedWith, sealedKey].join('.')}/`;

    const res = await sessionOf(w, { ...played, path });

    expect(res.status).toBe(404);
    expect(ErrorBody.parse(res.body).error.message).toMatch(/^This preview is over\./);
  });

  it('is over at once when the course is deleted', async () => {
    const courseId = await draft(w);
    const played = await preview(w, courseId);

    await deleteCourse(w.db, unnamed(w.org), courseId);

    expect(await statusesOf(w, played)).toEqual([404, 404, 404, 404]);
    expect((await askPreview(w, courseId)).status).toBe(404);
  });

  it('is over at once when the lesson is taken out of its course', async () => {
    const courseId = await draft(w);
    const module = await w.author.call('get', `/courses/${courseId}/modules`);
    const { revision, modules } = module.body as {
      revision: number;
      modules: { items: { id: string }[] }[];
    };
    const divided = await w.author.call('put', `/courses/${courseId}/modules`, {
      revision,
      modules: [{ title: 'One', items: [{ id: modules[0].items[0].id, title: 'Play' }] }],
    });
    const itemId = (divided.body as { modules: { items: { id: string }[] }[] }).modules[0].items[0]
      .id;
    const played = await preview(w, courseId, { itemId });
    expect(await statusesOf(w, played)).toEqual([200, 200, 200, 200]);

    await hideItem(w.db, itemId);

    expect(await statusesOf(w, played)).toEqual([404, 404, 404, 404]);
  });
});

describe('a preview where each package has a host name of its own', () => {
  it('plays on that of its package alone', async () => {
    const apart = await openPreviewWorld({ ...SETTINGS, origin: 'https://*.content.example.test' });
    const played = await preview(apart, await draft(apart));
    const [{ id }] = await apart.db.select({ id: scormPackages.id }).from(scormPackages);
    expect(played.host).toBe(`${id}.content.example.test`);
    expect(await statusesOf(apart, played)).toEqual([200, 200, 200, 200]);

    const other = { ...played, host: `${randomUUID()}.content.example.test` };
    expect(await statusesOf(apart, other)).toEqual([404, 404, 404, 404]);
    await apart.close();
  });
});

describe('an install that cannot play packages in the preview', () => {
  it('says so when it has no key, and learners still play them', async () => {
    const keyless = await openPlayerWorld();
    const at = await playable(keyless);

    const res = await askPreview(keyless, at.courseId);

    expect([res.status, codeOf(res)]).toEqual([409, 'launch_unavailable']);
    expect(await statusesOf(keyless, await play(at))).toEqual([200, 200, 200, 200]);
    await keyless.close();
  });
});
