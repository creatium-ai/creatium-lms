import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedOrganisation, seedPerson } from '@open-lms/db/testing';
import { errorOf } from '../../__tests__/learning-paths.js';
import { openWorld, type Actor, type World } from '../../__tests__/world.js';

let w: World;
let admin: Actor;

beforeAll(async () => {
  w = await openWorld();
  admin = await w.actor(['it_admin']);
});

afterAll(async () => {
  await w.close();
});

interface Made {
  id: string;
}
const make = async (path: string, body: object): Promise<string> =>
  ((await admin.call('post', path, body)).body as Made).id;
const PERSON = { email: 'first@example.test', displayName: 'Someone' };

/** What two admins can both change: where it is, how it was, and what each of them makes of it. */
const KINDS = [
  {
    what: 'the name of a person',
    start: async () =>
      `/people/${await make('/people', { ...PERSON, email: 'name@example.test' })}`,
    field: 'displayName',
    was: PERSON.displayName,
    theirs: 'Updated name',
    mine: 'My change',
  },
  {
    what: 'the email of a person',
    start: async () => `/people/${await make('/people', PERSON)}`,
    field: 'email',
    was: PERSON.email,
    theirs: 'theirs@example.test',
    mine: 'mine@example.test',
  },
  {
    what: 'the name of a group',
    start: async () => `/groups/${await make('/groups', { name: 'Sales' })}`,
    field: 'name',
    was: 'Sales',
    theirs: 'Sales west',
    mine: 'Sales east',
  },
  {
    what: 'the description of a group',
    start: async () => `/groups/${await make('/groups', { name: 'Support' })}`,
    field: 'description',
    was: null,
    theirs: 'Theirs',
    mine: 'Mine',
  },
  {
    what: 'the title of a learning path',
    start: async () => `/learning-paths/${await make('/learning-paths', { title: 'Start' })}`,
    field: 'title',
    was: 'Start',
    theirs: 'Theirs',
    mine: 'Mine',
  },
  {
    what: 'the name of a team',
    start: async () =>
      `/org-units/${await make('/org-units', { name: 'Field', kind: 'team', parentId: null })}`,
    field: 'name',
    was: 'Field',
    theirs: 'Field west',
    mine: 'Field east',
  },
];

describe.each(KINDS)('$what', ({ start, field, was, theirs, mine }) => {
  it('is kept as someone else has saved it, and a second try from there is saved', async () => {
    const path = await start();
    const save = (value: string, seen: object = {}) =>
      admin.call('patch', path, { [field]: value, ...seen });
    const onlySeen = await admin.call('patch', path, { was: { [field]: was } });
    expect(onlySeen.status).toBe(400);
    expect((await save(theirs)).status).toBe(200);

    const refused = await save(mine, { was: { [field]: was } });

    expect([refused.status, errorOf(refused).code]).toEqual([409, 'conflict']);
    expect(errorOf(refused).details?.map((detail) => detail.path)).toEqual([field]);
    expect(JSON.stringify(refused.body)).not.toContain(theirs);
    expect((await admin.call('get', path)).body).toMatchObject({ [field]: theirs });

    expect((await save(mine, { was: { [field]: theirs } })).body).toMatchObject({ [field]: mine });
    // The same once more, as after an answer that never came.
    expect((await save(mine, { was: { [field]: theirs } })).status).toBe(200);
  });
});

describe('the place of a team', () => {
  const team = (name: string) => make('/org-units', { name, kind: 'team', parentId: null });

  it('is kept when someone else moved it, and named', async () => {
    const [id, west, east] = [await team('Moves'), await team('West'), await team('East')];
    const move = (parentId: string, seen: object = {}) =>
      admin.call('patch', `/org-units/${id}`, { parentId, ...seen });
    await move(west);

    const refused = await move(east, { was: { parentId: null } });

    expect(refused.status).toBe(409);
    expect(errorOf(refused).details?.map((detail) => detail.path)).toEqual(['parentId']);
    expect((await move(east, { was: { parentId: west } })).status).toBe(200);
  });
});

describe('the same thing of another company', () => {
  it('is not found, whatever was seen', async () => {
    const id = await seedPerson(w.db, await seedOrganisation(w.db));
    const change = { email: 'mine@example.test', was: { email: 'guess@example.test' } };
    expect((await admin.call('patch', `/people/${id}`, change)).status).toBe(404);
  });
});
