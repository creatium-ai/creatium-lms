import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findMailSettings, schema } from '@open-lms/db';
import { openTestDb, seedOrganisation, type OpenTestDb } from '@open-lms/db/testing';
import { secretBox, type SecretBox } from '../../secrets/secret-box.js';
import { savedMail, toStore } from '../settings.js';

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
const log = vi.fn();
const read = (key?: SecretBox) => savedMail(t.db, key, log)();

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  await t.db.delete(schema.mailSettings);
  await t.db.delete(schema.organisations);
  await seedOrganisation(t.db);
  vi.stubEnv('COMPANY_SIGN_UP', 'false');
  log.mockClear();
});
afterEach(() => vi.unstubAllEnvs());

describe('reading saved mail settings at startup and between changes', () => {
  it('reads no server, then a relay without a password', async () => {
    expect(await read(box)).toBeUndefined();
    const relay = { ...fields, username: '', fromName: '' };
    await t.db.insert(schema.mailSettings).values(toStore(relay, undefined, box));
    expect(await read(box)).toEqual({
      host: fields.host,
      port: 465,
      secure: true,
      from: fields.fromAddress,
      typedIn: true,
    });
  });

  it('seals the password again so the previous install key can go', async () => {
    await t.db.insert(schema.mailSettings).values(toStore(fields, password, box));
    const next = randomBytes(32);
    await read(secretBox(next, key));
    const current = await read(secretBox(next));
    expect(current).toMatchObject({
      user: 'sender',
      password,
      from: '"Courses, Events" <sender@example.test>',
    });
    expect(await findMailSettings(t.db)).toMatchObject({ ...fields, updatedBy: null });
    await expect(read(box)).rejects.toThrow();
  });

  it.each([{ host: 'other.example.test' }, { username: 'other' }])(
    'will not open a password moved in the database to %o',
    async (change) => {
      await t.db
        .insert(schema.mailSettings)
        .values({ ...toStore(fields, password, box), ...change });
      await expect(read(box)).rejects.toThrow();
    },
  );
});

describe('an account saved before other companies could join', () => {
  const shared = async (how: string) =>
    how === 'sign-up is opened' ? vi.stubEnv('COMPANY_SIGN_UP', 'true') : seedOrganisation(t.db);

  it.each(['sign-up is opened', 'a second company is there'])(
    'is not used once %s, and the log says so once',
    async (how) => {
      await t.db.insert(schema.mailSettings).values(toStore(fields, password, box));
      const next = savedMail(t.db, box, log);
      expect(await next()).toMatchObject({ host: fields.host });
      await shared(how);
      expect(await next()).toBeUndefined();
      expect(await next()).toBeUndefined();
      expect(log).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(log.mock.calls)).toContain('SMTP_HOST');
      expect(JSON.stringify(log.mock.calls)).not.toContain(fields.host);
    },
  );

  it('says nothing on a shared install that has none', async () => {
    vi.stubEnv('COMPANY_SIGN_UP', 'true');
    expect(await read(box)).toBeUndefined();
    expect(log).not.toHaveBeenCalled();
  });
});
