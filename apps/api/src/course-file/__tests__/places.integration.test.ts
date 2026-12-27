import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, expect, it, onTestFinished, vi } from 'vitest';
import { type RawBody } from '../../http/raw-body.js';
import { importCourse } from '../import.js';
import { type CourseWorld, openCourseWorld } from './course-world.js';

let w: CourseWorld;

beforeAll(async () => {
  w = await openCourseWorld();
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await w.close();
});

it('leaves a place for others when one company sends two files at once', async () => {
  vi.stubEnv('COMPANY_SIGN_UP', 'true');
  vi.stubEnv('COMPANY_ADDRESSES', 'true');
  const bodies: PassThrough[] = [];
  /** Starts to send a file, and never comes to its end. */
  const send = (organisationId: string) => {
    const open: RawBody['open'] = (via) => {
      const body = new PassThrough();
      bodies.push(body);
      return via ? body.once('error', (err) => via.destroy(err)).pipe(via) : body;
    };
    const actor = { organisationId, id: null, requestId: null };
    const stores = { packages: w.media, videos: w.media };
    const context = {
      db: w.db,
      stores,
      actor,
      log: () => {},
      here: { maxVideoBytes: 1, maxLessonFileBytes: 1 },
    };
    return importCourse(context, { length: 1, open });
  };
  const running = [send(w.org), send(w.org)];
  onTestFinished(async () => {
    bodies.forEach((body) => body.destroy(new Error('left')));
    await Promise.allSettled(running);
  });
  await vi.waitFor(() => expect(bodies).toHaveLength(2));
  const refused = vi.fn();
  running.push(send(w.org));
  running[2].catch(refused);
  const busy = expect.objectContaining({ code: 'too_many_requests' });
  await vi.waitFor(() => expect(refused).toHaveBeenCalledWith(busy));
  running.push(send(w.otherOrg));
  await vi.waitFor(() => expect(bodies).toHaveLength(3));
});
