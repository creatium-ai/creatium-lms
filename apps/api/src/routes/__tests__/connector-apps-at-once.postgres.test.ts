import { randomBytes } from 'node:crypto';
import { type PersonalProvider } from '@open-lms/connectors';
import { schema } from '@open-lms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  meetAt,
  openRealWorld,
  POSTGRES_URL,
  statusesOf,
  type RealWorld,
} from '../../__tests__/at-once.js';
import { type Actor } from '../../__tests__/world.js';
import { secretBox } from '../../modules/connectors/secret-box.js';

const APP = '/admin/connector-apps/linear';
const linear: PersonalProvider = {
  id: 'linear',
  name: 'Linear',
  kinds: ['ticket'],
  signInUrl: ({ state }) => `https://linear.example.test/?state=${state}`,
  finish: async () => 'made-up-token',
  refusesApp: async () => false,
  open: () => ({ check: async () => {}, records: async function* () {} }),
  revoke: async () => {},
};

describe.skipIf(!POSTGRES_URL)('two changes of the app of one connector', () => {
  let world: RealWorld;
  let one: Actor;
  let two: Actor;
  let learner: Actor;

  beforeAll(async () => {
    const personal = { returnUrl: 'https://lms.example.test/return', providers: [linear] };
    const connectors = { box: secretBox(randomBytes(32)), personal };
    world = await openRealWorld('connector_apps', { connectors });
  });
  afterAll(() => world.close());
  beforeEach(async () => {
    [one, two] = await world.twoAdmins();
    learner = await world.actor([], one.organisationId);
  });

  const save = (by: Actor, clientId: string, seen: string) => () =>
    by.call('put', `${APP}?savedAt=${seen}`, { clientId, clientSecret: 'made-up' });
  const remove = (by: Actor, seen: string) => () => by.call('delete', `${APP}?savedAt=${seen}`);
  const now = async () => (await one.call('get', '/admin/connector-apps')).body.items[0];

  it.each(['connector_apps', 'audit_events'])(
    'keep the first of two first saves (%s)',
    async (table) => {
      const sent = await meetAt(world.real, table, [
        save(one, 'one', 'none'),
        save(two, 'two', 'none'),
      ]);

      expect(statusesOf(sent).sort()).toEqual([204, 409]);
      expect((await now()).clientId).toBe(sent[0].status === 204 ? 'one' : 'two');
    },
  );

  it('do not save over one that is being removed, nor remove one that is being saved', async () => {
    await save(one, 'was', 'none')();
    const { savedAt } = await now();
    const kept = await meetAt(world.real, 'audit_events', [
      save(one, 'new', savedAt),
      remove(two, savedAt),
    ]);
    expect(statusesOf(kept)).toEqual([204, 409]);

    const next = (await now()).savedAt;
    const gone = await meetAt(world.real, 'audit_events', [
      remove(one, next),
      save(two, 'late', next),
    ]);
    expect(statusesOf(gone)).toEqual([204, 409]);
    expect((await now()).clientId).toBeNull();
  });

  describe('while a person comes back from connecting', () => {
    const connections = () =>
      world.db.$count(
        schema.connectorConnections,
        eq(schema.connectorConnections.userId, learner.id),
      );
    async function comeBack() {
      await save(one, 'app', 'none')();
      const { body } = await learner.call('post', '/me/connectors/linear/sign-in');
      const state = new URL(body.url).searchParams.get('state');
      return () => learner.call('post', '/me/connectors/finish', { state, code: 'c' });
    }

    it('leave no connection behind when the app goes after it', async () => {
      const finish = await comeBack();
      const { savedAt } = await now();

      const sent = await meetAt(world.real, 'audit_events', [finish, remove(one, savedAt)]);

      expect(statusesOf(sent)).toEqual([200, 204]);
      expect(await connections()).toBe(0);
    });

    it('make none when the app goes before it', async () => {
      const finish = await comeBack();
      const { savedAt } = await now();

      const sent = await meetAt(world.real, 'audit_events', [remove(one, savedAt), finish]);

      expect(statusesOf(sent)).toEqual([204, 404]);
      expect(await connections()).toBe(0);
    });
  });
});
