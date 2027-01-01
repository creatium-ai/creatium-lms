import { afterAll, beforeAll, expect, it } from 'vitest';
import { allWebhooks, findWebhook, schema } from '@open-lms/db';
import { type Actor, type World } from '../../__tests__/world.js';
import { secretBox } from '../../modules/secrets/secret-box.js';
import { resealWebhooks } from '../reseal.js';
import { openSecrets } from '../secrets.js';
import { added, INSTALL_KEY, openWebhookWorld, pathOf, WEBHOOKS } from './webhook-world.js';

const NEW_KEY = Buffer.alloc(32, 8);
const both = secretBox(NEW_KEY, INSTALL_KEY);

let world: World;
let admin: Actor;
beforeAll(async () => {
  world = await openWebhookWorld();
  admin = await world.actor(['admin']);
});
afterAll(() => world.close());

async function logOf(box = both): Promise<object[]> {
  const lines: object[] = [];
  await resealWebhooks(world.db, box, (line) => lines.push(line));
  return lines;
}

it('moves both secrets to a new install key, so that the previous one can go', async () => {
  const { id, secret: first } = await added(admin);
  const renewed = await admin.call('post', pathOf(id, '/secret'), { revision: 0 });
  const before = (await admin.call('get', WEBHOOKS)).body;

  const msg = 'webhook secrets sealed again';
  expect(await logOf()).toEqual([{ level: 'info', msg, sealed: 1, lost: 0 }]);
  const row = (await findWebhook(world.db, world.org, id))!;
  const withoutPrevious = openSecrets(secretBox(NEW_KEY), row, new Date());
  expect(withoutPrevious).toEqual([renewed.body.secret, first]);
  expect(row).toMatchObject({ revision: before.items[0].revision });
  expect(row.updatedAt.toISOString()).toBe(before.items[0].updatedAt);
  expect(await logOf()).toEqual([]);
});

it('also when only the one before it was sealed with the previous key', async () => {
  const [row] = await allWebhooks(world.db);
  const old = secretBox(INSTALL_KEY).seal('whsec_old', {
    ...{ organisationId: row.organisationId, provider: row.id },
    ...{ secretFor: 'webhook', sentTo: row.url },
  });
  const sealed = { oldSealedSecret: old.sealedKey, oldSealedWith: old.sealedWith };
  await world.db.update(schema.webhookEndpoints).set(sealed);
  expect(await logOf()).toMatchObject([{ sealed: 1, lost: 0 }]);
  const [after] = await allWebhooks(world.db);
  expect(openSecrets(secretBox(NEW_KEY), after, new Date())?.[1]).toBe('whsec_old');
});

it('says how many it cannot open, and leaves them as they are', async () => {
  const [before] = await allWebhooks(world.db);
  const other = secretBox(Buffer.alloc(32, 9));
  expect(await logOf(other)).toMatchObject([{ sealed: 0, lost: 1 }]);
  expect(await allWebhooks(world.db)).toEqual([before]);
});
