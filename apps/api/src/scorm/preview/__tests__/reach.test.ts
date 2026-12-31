import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commit,
  play,
  playable,
  type Played,
  type PlayerWorld,
  sessionOf,
} from '../../__tests__/player-world.js';
import { type Answered, load, openPreviewWorld, preview, rulesOf } from './preview-world.js';

// The scripts of a package run in the browser of an author who is signed in, and may do much more
// than a learner. So under a preview's address they get what they get under a launch's, and no more.

let w: PlayerWorld;
let courseId: string;
let seen: Played;
let real: Played;
beforeAll(async () => {
  w = await openPreviewWorld();
  const at = await playable(w);
  courseId = at.courseId;
  seen = await preview(w, courseId);
  real = await play(at);
});
afterAll(() => w.close());

async function answersTo(played: Played): Promise<Answered[]> {
  return [
    await load(w, played, ''),
    await load(w, played, 'f/index.html'),
    await load(w, played, 'f/js/app.js'),
    await sessionOf(w, played),
    await commit(w, played, 0, { 'cmi.core.lesson_location': '3' }),
    await load(w, played, 'f/js/app.js').set('service-worker', 'script'),
    await load(w, played, 'f/nothing.html'),
  ];
}

describe('what a browser lets a SCORM package do in the preview', () => {
  it('is what it lets it do for a learner: the same headers on every answer', async () => {
    const [inPreview, forLearner] = [await answersTo(seen), await answersTo(real)];

    expect(inPreview.map(rulesOf)).toEqual(forLearner.map(rulesOf));
    expect(inPreview.map(({ status }) => status)).toEqual([200, 200, 200, 200, 200, 404, 404]);
    expect(rulesOf(inPreview[0])['content-security-policy']).toContain("default-src 'none'");
  });

  it('sets no cookie, and lets no other site read an answer', async () => {
    for (const { headers } of await answersTo(seen)) {
      expect(headers).not.toHaveProperty('set-cookie');
      expect(headers).not.toHaveProperty('access-control-allow-origin');
      expect(headers['cross-origin-resource-policy']).toBe('same-origin');
    }
  });

  it('is told as much of the person as of a learner', async () => {
    const [mine, theirs] = [await sessionOf(w, seen), await sessionOf(w, real)];
    const { learner, ...rest } = mine.body as { learner: object };
    const { learner: other, ...others } = theirs.body as { learner: object };

    expect(Object.keys(learner)).toEqual(Object.keys(other));
    expect(Object.keys(rest).sort()).toEqual(Object.keys(others).sort());
  });
});

describe('the secret in the address of a package in the preview', () => {
  const secret = () => seen.path.split('/')[2];

  it('opens nothing on the API, whose addresses a package may call too', async () => {
    const paths = [
      seen.path,
      `${seen.path}session`,
      `/courses/${courseId}/preview/outline`,
      `/courses/${courseId}`,
      '/me',
    ];
    for (const path of paths) {
      const { status } = await request(w.server)
        .get(path)
        .set('authorization', `Bearer ${secret()}`);
      expect([path, [401, 404].includes(status)]).toEqual([path, true]);
    }
  });

  it('is all that counts: the author’s own sign-in opens nothing beside it', async () => {
    const authorization = `Bearer ${w.author.token}`;
    const wrong = { ...seen, path: `/p/${secret().slice(0, -4)}AAAA/` };

    for (const file of ['', 'f/index.html']) {
      expect((await load(w, wrong, file).set('authorization', authorization)).status).toBe(404);
    }
    for (const path of ['/me', `/courses/${courseId}`]) {
      const res = await load(w, { ...seen, path }, '').set('authorization', authorization);
      expect([path, res.status]).toEqual([path, 404]);
    }
  });
});
