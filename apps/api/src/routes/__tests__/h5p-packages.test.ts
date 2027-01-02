import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CourseModules,
  ErrorBody,
  MyCourse,
  ScormPackage,
  UploadedScormItem,
} from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import { secretBox } from '../../modules/secrets/secret-box.js';
import {
  content,
  described,
  FAKE_PLAYER,
  quiz,
  SAYS_NOTHING,
} from '../../scorm/h5p/__tests__/h5p-files.js';
import { buildZip } from '../../scorm/package/__tests__/zip-builder.js';
import { draft, load, preview } from '../../scorm/preview/__tests__/preview-world.js';
import {
  commit,
  newCourse,
  openPlayerWorld,
  play,
  playable,
  type PlayerWorld,
  sessionOf,
} from '../../scorm/__tests__/player-world.js';

const RESULT = {
  'cmi.core.score.min': '0',
  'cmi.core.score.max': '100',
  'cmi.core.score.raw': '75',
  'cmi.core.lesson_status': 'completed',
};

let w: PlayerWorld;
beforeAll(async () => {
  const box = secretBox(randomBytes(32));
  w = await openPlayerWorld(undefined, undefined, { box, h5p: FAKE_PLAYER });
  await w.author.call('get', '/me');
});
afterAll(() => w.close());

const contentOf = async (courseId: string) =>
  ((await w.author.call('get', `/courses/${courseId}`)).body as { content: object }).content;

describe('H5P content', () => {
  it('plays in our page, and is done with its score once it says so', async () => {
    const at = await playable(w, quiz());
    expect(await contentOf(at.courseId)).toEqual({ kind: 'scorm', format: 'h5p' });
    const played = await play(at);
    const session = await sessionOf(w, played);
    expect(session.body).toMatchObject({
      launchHref: '../h5p',
      settings: { scormVersion: '1.2', masteryScore: null },
    });
    const mine = async () =>
      MyCourse.parse((await at.learner.call('get', `/me/courses/${at.courseId}`)).body);
    expect((await mine()).state).not.toBe('completed');

    expect((await commit(w, played, 0, RESULT)).body).toMatchObject({ completed: true });
    expect((await mine()).state).toBe('completed');
    const { scormAttempts } = schema;
    const stored = await w.db
      .select()
      .from(scormAttempts)
      .where(eq(scormAttempts.attemptId, played.attemptId));
    expect(stored).toMatchObject([{ scoreRaw: 75, scoreScaled: 0.75 }]);
    // Opened again, it starts with what was reached.
    const again = await play(at);
    const reopened = (await sessionOf(w, again)).body as { stored: object };
    expect(reopened.stored).toMatchObject({ lessonStatus: 'completed' });
  });

  it('is done on opening when nothing in it ever says so', async () => {
    const at = await playable(w, quiz(SAYS_NOTHING));
    const silent = { kind: 'scorm', untracked: true, format: 'h5p' };
    expect(await contentOf(at.courseId)).toEqual(silent);
    const played = await play(at);
    expect((await sessionOf(w, played)).status).toBe(200);
    const res = await at.learner.call('get', `/me/courses/${at.courseId}`);
    expect(MyCourse.parse(res.body).state).toBe('completed');
  });

  it('has its page and its player on the content origin alone', async () => {
    const played = await play(await playable(w, quiz()));
    const page = await load(w, played, 'h5p');
    expect(page.status).toBe(200);
    const sources = [...page.text.matchAll(/(?:src|data-frame-\w+)="([^"]+)"/gu)];
    const addresses = sources.map(([, address]) => address);
    expect(addresses).toHaveLength(4);
    for (const address of addresses) {
      expect(address).toMatch(/^\/_lms\//u);
      const file = await request(w.content).get(address).set('host', played.host);
      expect([address, file.status]).toEqual([address, 200]);
    }
    const policy = page.headers['content-security-policy'];
    expect(policy).toContain("frame-ancestors 'self'");
    // Nothing in it may come from another site.
    expect(policy).toMatch(/^default-src 'self' data: blob:; script-src 'self' /u);
    expect(policy.replace(/frame-ancestors.*$/u, '')).not.toContain('http');
    expect((await load(w, played, 'f/content/content.json')).status).toBe(200);
    const made = { ...played, path: '/s/made-up/' };
    expect((await load(w, made, 'h5p')).status).toBe(404);
  });

  it('plays in the preview of a course', async () => {
    const shown = await preview(w, await draft(w, quiz()));
    expect((await load(w, shown, 'h5p')).text).toContain('id="h5p"');
    expect((await load(w, { ...shown, path: '/p/made-up/' }, 'h5p')).status).toBe(404);
  });

  it('is a lesson of a module that says what it is', async () => {
    const courseId = await newCourse(w);
    const modules = [{ title: 'Practice', items: [] }];
    const put = await w.author.call('put', `/courses/${courseId}/modules`, {
      revision: 0,
      modules,
    });
    const [{ id }] = CourseModules.parse(put.body).modules;
    const path = `/courses/${courseId}/modules/${id}/scorm-package`;
    const res = await w.author.upload(path, quiz(), undefined, 'post');
    const { course, package: added } = UploadedScormItem.parse(res.body);
    expect(added.scormVersion).toBe('h5p');
    expect(course.modules[0].items).toMatchObject([
      { title: 'Fire safety quiz', content: { format: 'h5p' }, package: { format: 'h5p' } },
    ]);
  });
});

it('is refused on a server without the player, and nothing of it is kept', async () => {
  const without = await openPlayerWorld();
  try {
    const courseId = await newCourse(without);
    const path = `/courses/${courseId}/scorm-package`;
    const res = await without.author.upload(path, quiz());
    expect(res.status).toBe(422);
    expect(JSON.stringify(ErrorBody.parse(res.body))).toContain('h5p_not_set_up');
    const { scormPackages } = schema;
    expect(await without.db.select().from(scormPackages)).toEqual([]);
  } finally {
    await without.close();
  }
});

it('says which library a file leaves out', async () => {
  const path = `/courses/${await newCourse(w)}/scorm-package`;
  const res = await w.author.upload(path, buildZip([described('H5P.Quiz'), content()]));
  expect(res.status).toBe(422);
  const { details } = ErrorBody.parse(res.body).error;
  expect(details?.map((detail) => detail.path)).toEqual(['h5p_library_missing/H5P.Quiz-1.0']);
});

it('gives way to another file in its place, silent or not', async () => {
  const courseId = await newCourse(w);
  const path = `/courses/${courseId}/scorm-package`;
  for (const [zip, version] of [
    [quiz(), 'h5p'],
    [quiz(SAYS_NOTHING), 'h5p_silent'],
  ] as const) {
    const res = await w.author.upload(path, zip);
    expect(ScormPackage.parse(res.body).scormVersion).toBe(version);
  }
  expect(await contentOf(courseId)).toMatchObject({ untracked: true });
});
