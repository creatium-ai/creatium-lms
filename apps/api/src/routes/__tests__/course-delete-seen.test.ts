import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorBody } from '@open-lms/contracts';
import { seedCourse } from '@open-lms/db/testing';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let author: Actor;

beforeAll(async () => {
  w = await openWorld();
  author = await w.actor(['author']);
});
afterAll(() => w.close());

const remove = (id: string, query = '') => author.call('delete', `/courses/${id}${query}`);
const status = async (id: string) => (await author.call('get', `/courses/${id}`)).status;

describe('DELETE /courses/:courseId with what was seen', () => {
  it('says 409 at wasPublished when a draft was published since, and deletes it once seen', async () => {
    const id = await seedCourse(w.db, w.org, { published: true });
    const res = await remove(id, '?wasPublished=false');
    expect(res.status).toBe(409);
    const { error } = ErrorBody.parse(res.body);
    expect([error.code, error.details?.map(({ path }) => path)]).toEqual([
      'conflict',
      ['wasPublished'],
    ]);
    expect(await status(id)).toBe(200);
    expect((await remove(id, '?wasPublished=true')).status).toBe(200);
    expect(await status(id)).toBe(404);
  });

  it('goes on as before without it', async () => {
    expect((await remove(await seedCourse(w.db, w.org, { published: true }))).status).toBe(200);
  });

  it.each(['?wasPublished=no', '?published=false'])(
    'refuses %s with 400, and deletes nothing',
    async (query) => {
      const id = await seedCourse(w.db, w.org);
      expect((await remove(id, query)).status).toBe(400);
      expect(await status(id)).toBe(200);
    },
  );
});
