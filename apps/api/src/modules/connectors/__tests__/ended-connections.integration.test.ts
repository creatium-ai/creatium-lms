import { randomBytes } from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { hubspotProvider } from '@open-lms/connectors/providers';
import { schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox } from '../secret-box.js';
import { syncDue } from '../sync.js';
import { connect } from './connected.js';

/** The first read of this column does not come back, as when the database is gone for a moment. */
function failOnce({ db }: OpenTestDb, column: string): void {
  const select = db.select.bind(db) as (fields: object) => unknown;
  let failed = false;
  vi.spyOn(db, 'select').mockImplementation(((fields: object) => {
    if (!failed && column in fields) {
      failed = true;
      throw new Error('the connection to the database was lost');
    }
    return select(fields);
  }) as typeof db.select);
}

it('revokes the others when one ended connection cannot be revoked', async () => {
  const t = await openTestDb();
  try {
    const box = secretBox(randomBytes(32));
    await connect(t, box, 0);
    await connect(t, box, 1);
    await connect(t, box, 2);
    await t.db.update(schema.users).set({ status: 'deactivated', deactivatedAt: new Date() });
    failOnce(t, 'clientId');
    const revoke = vi.fn(async () => {});
    const providers = [{ ...hubspotProvider(), revoke }];
    const personal = { returnUrl: 'https://lms.example.test/return', providers };
    const lines: unknown[] = [];

    await syncDue(t.db, { box, personal }, (line) => lines.push(line));

    expect(revoke).toHaveBeenCalledTimes(2);
    expect(lines).toEqual([
      {
        level: 'error',
        msg: 'connector of a deactivated person removed, but not revoked',
        provider: 'hubspot',
        reason: 'the connection to the database was lost',
      },
      ...Array.from({ length: 2 }, () => ({
        level: 'info',
        msg: 'connector of a deactivated person removed',
        provider: 'hubspot',
        revoked: true,
      })),
    ]);
  } finally {
    await t.close();
  }
});

it('leaves the others for the next look when the server stops at the first', async () => {
  const t = await openTestDb();
  try {
    const box = secretBox(randomBytes(32));
    await connect(t, box, 0);
    await connect(t, box, 1);
    await connect(t, box, 2);
    await t.db.update(schema.users).set({ status: 'deactivated', deactivatedAt: new Date() });
    // The first server ends while the provider has not answered yet.
    const revoke = vi.fn(async () => {}).mockImplementationOnce(() => new Promise(() => {}));
    const providers = [{ ...hubspotProvider(), revoke }];
    const connectors = {
      box,
      personal: { returnUrl: 'https://lms.example.test/return', providers },
    };
    void syncDue(t.db, connectors, () => {});
    await vi.waitFor(() => expect(revoke).toHaveBeenCalledOnce());

    await syncDue(t.db, connectors, () => {});

    expect(revoke).toHaveBeenCalledTimes(3);
    expect(await t.db.$count(schema.connectorConnections)).toBe(0);
  } finally {
    await t.close();
  }
});
