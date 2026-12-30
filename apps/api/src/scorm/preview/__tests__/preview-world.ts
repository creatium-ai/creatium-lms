import { randomBytes } from 'node:crypto';
import request from 'supertest';
import { ItemLaunchResponse } from '@open-lms/contracts';
import { type OpenTestDb } from '@open-lms/db/testing';
import { type Actor } from '../../../__tests__/world.js';
import { secretBox } from '../../../modules/secrets/secret-box.js';
import {
  newCourse,
  openPlayerWorld,
  packageZip,
  type Played,
  type PlayerWorld,
  SETTINGS,
  upload,
} from '../../__tests__/player-world.js';

/** An install with a key, so that packages play in the preview. */
export async function openPreviewWorld(
  settings = SETTINGS,
  on?: OpenTestDb,
  box = secretBox(randomBytes(32)),
): Promise<PlayerWorld> {
  const w = await openPlayerWorld(settings, undefined, { box, on });
  // The first request after a sign-in may keep the roles that came with it, whatever it asks for.
  await w.author.call('get', '/me');
  return w;
}

/** A course with a package that nobody has and that is not published. */
export async function draft(w: PlayerWorld, zip = packageZip()): Promise<string> {
  const courseId = await newCourse(w);
  await upload(w, courseId, zip);
  return courseId;
}

export const askPreview = (
  w: PlayerWorld,
  courseId: string,
  { itemId = courseId, as = w.author }: { itemId?: string; as?: Actor } = {},
) => as.call('post', `/courses/${courseId}/preview/items/${itemId}/open`);

/** Opens a SCORM lesson in the preview, as `play` does for a learner. */
export async function preview(
  w: PlayerWorld,
  courseId: string,
  more?: { itemId?: string; as?: Actor },
): Promise<Played> {
  const res = await askPreview(w, courseId, more);
  const opened = ItemLaunchResponse.parse(res.body);
  const url = new URL(opened.scorm?.playerUrl ?? '');
  const { attemptId } = opened.attempt;
  return { attemptId, path: url.pathname, host: url.hostname, page: 0 };
}

export const load = (w: PlayerWorld, { path, host }: Played, file: string) =>
  request(w.content).get(`${path}${file}`).set('host', host);

export type Answered = Pick<request.Response, 'status' | 'headers'>;

// These say which answer it is, and not what a browser lets a script do.
const OF_ITS_OWN = new Set(['date', 'etag', 'last-modified', 'content-length', 'x-request-id']);
/** What an answer lets a browser and the scripts in it do. */
export const rulesOf = ({ status, headers }: Answered) => ({
  status,
  ...Object.fromEntries(
    Object.entries(headers as Record<string, string>).filter(([name]) => !OF_ITS_OWN.has(name)),
  ),
});
