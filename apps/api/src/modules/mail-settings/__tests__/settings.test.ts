import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { findMailSettings, schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox } from '../../secrets/secret-box.js';
import { readSavedMail, toStore } from '../settings.js';

const fields = {
  host: 'smtp.example.test',
  port: 465,
  secure: true,
  username: 'sender',
  fromName: 'Courses, Events',
  fromAddress: 'sender@example.test',
};
const password = randomUUID();
const key = randomBytes(32);
const box = secretBox(key);
let t: OpenTestDb;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(schema.mailSettings);
});

describe('reading saved mail settings at startup and between changes', () => {
  it('reads no server, then a relay without a password', async () => {
    expect(await readSavedMail(t.db, box)).toBeUndefined();
    const relay = { ...fields, username: '', fromName: '' };
    await t.db.insert(schema.mailSettings).values(toStore(relay, undefined, box));
    expect(await readSavedMail(t.db, box)).toEqual({
      host: fields.host,
      port: 465,
      secure: true,
      from: fields.fromAddress,
    });
  });

  it('seals the password again so the previous install key can go', async () => {
    await t.db.insert(schema.mailSettings).values(toStore(fields, password, box));
    const next = randomBytes(32);
    await readSavedMail(t.db, secretBox(next, key));
    const current = await readSavedMail(t.db, secretBox(next));
    expect(current).toMatchObject({
      user: 'sender',
      password,
      from: '"Courses, Events" <sender@example.test>',
    });
    expect(await findMailSettings(t.db)).toMatchObject({ ...fields, updatedBy: null });
    await expect(readSavedMail(t.db, box)).rejects.toThrow();
  });

  it.each([{ host: 'other.example.test' }, { username: 'other' }])(
    'will not open a password moved in the database to %o',
    async (change) => {
      await t.db
        .insert(schema.mailSettings)
        .values({ ...toStore(fields, password, box), ...change });
      await expect(readSavedMail(t.db, box)).rejects.toThrow();
    },
  );
});
