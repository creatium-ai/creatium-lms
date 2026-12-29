import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ErrorBody, GroupRoleMapping } from '@open-lms/contracts';
import { seedOrganisation } from '@open-lms/db/testing';
import { openWorld, type Caller, type World } from '../../__tests__/org-tree-world.js';

const PATH = '/admin/group-role-mappings';
let w: World;
let admin: Caller;
let path: string;

beforeAll(async () => {
  w = await openWorld();
});

beforeEach(async () => {
  admin = await w.signedIn(await seedOrganisation(w.db), 'admin');
  const made = await w.as(admin).post(PATH).send({ groupPath: '/Sales', role: 'author' });
  path = `${PATH}/${GroupRoleMapping.parse(made.body).id}`;
});

afterAll(async () => {
  await w.close();
});

const roleNow = async () => (await w.as(admin).get(path)).body.role;
const changeTo = (body: object) => w.as(admin).patch(path).send(body);

describe('a mapping someone else changed since it was seen', () => {
  beforeEach(async () => {
    await changeTo({ role: 'manager' }).expect(200);
  });

  it.each([
    ['changed', () => changeTo({ role: 'auditor', seenRole: 'author' })],
    ['removed', () => w.as(admin).delete(`${path}?seenRole=author`)],
  ])('is not %s, and the answer says it is about what was seen', async (_, send) => {
    const refused = await send().expect(409);
    const { code, details } = ErrorBody.parse(refused.body).error;
    expect([code, details?.map((detail) => detail.path)]).toEqual(['conflict', ['seenRole']]);
    expect(await roleNow()).toBe('manager');
  });

  it('is changed and removed by those who saw it so, and by those who do not say', async () => {
    await changeTo({ role: 'auditor', seenRole: 'manager' }).expect(200);
    await changeTo({ role: 'author' }).expect(200);
    await w.as(admin).delete(`${path}?seenRole=author`).expect(204);
    await w.as(admin).delete(`${path}?seenRole=author`).expect(404);
  });
});

it('tells another organisation nothing, whether it guesses the role or not', async () => {
  const stranger = w.as(await w.signedIn(await seedOrganisation(w.db), 'admin'));
  for (const seenRole of ['author', 'manager']) {
    await stranger.patch(path).send({ role: 'auditor', seenRole }).expect(404);
    await stranger.delete(`${path}?seenRole=${seenRole}`).expect(404);
  }
  expect(await roleNow()).toBe('author');
});

it('wants a role it knows, and a change beside the one that was seen', async () => {
  await changeTo({ seenRole: 'author' }).expect(400);
  await changeTo({ role: 'manager', seenRole: 'owner' }).expect(400);
  await w.as(admin).delete(`${path}?seenRole=owner`).expect(400);
  await w.as(admin).delete(`${path}?seen=author`).expect(400);
  expect(await roleNow()).toBe('author');
});
