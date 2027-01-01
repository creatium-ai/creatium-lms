import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pageOf } from '../../__tests__/audit-log.js';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { storedDetails } from '../../audit.js';
import { WEBHOOK_DETAILS } from '../../audit-webhooks.js';
import { removeWebhook } from '../change.js';
import { madeWebhook, RULES } from './seeds.js';

describe('what the audit log keeps', () => {
  let t: OpenTestDb;
  beforeAll(async () => {
    t = await openTestDb();
  });
  afterAll(() => t.close());

  it('names a webhook by its host, and one that was removed not at all', async () => {
    const org = await seedOrganisation(t.db);
    const admin = await seedActor(t.db, org, 'it_admin');
    const { id } = await madeWebhook(t.db, admin);
    const subjects = async () => (await pageOf(t.db, org)).events.map(({ subject }) => subject);
    const named = { type: 'webhook', id, name: 'hooks.example.test', status: 'active' };
    expect(await subjects()).toEqual([named]);
    await removeWebhook(t.db, admin, RULES, id);
    const gone = { type: 'webhook', id, name: null, status: 'deleted' };
    expect(await subjects()).toEqual([gone, gone]);
  });
});

describe('its details', () => {
  it.each([
    'https://hooks.example.test/',
    'hooks.example.test/one',
    'hooks.example.test?key=private',
    'user:pass@hooks.example.test',
    '',
  ])('refuse %j, which is more or less than a host', (webhookHost) => {
    expect(() => WEBHOOK_DETAILS['webhook.removed']({ webhookHost })).toThrow('host');
  });

  it('drop what nobody named, such as a secret', () => {
    const sloppy = { webhookHost: 'hooks.example.test', secret: 'whsec_x', url: 'https://x.test' };
    expect(storedDetails('webhook.secret_renewed', sloppy)).toEqual({
      webhookHost: 'hooks.example.test',
    });
  });
});
