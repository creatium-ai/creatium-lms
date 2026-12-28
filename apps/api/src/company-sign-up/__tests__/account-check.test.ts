import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { saveCompanySignUp, schema } from '@open-lms/db';
import { openTestDb, type OpenTestDb } from '@open-lms/db/testing';
import { type LogEntry } from '../../http/request-context.js';
import { fakeMailer } from '../../mail/mailer.js';
import { readyCourse } from '../../sample-courses/__tests__/ready-course.js';
import { type AdminAccounts } from '../accounts.js';
import { codeHash } from '../code.js';
import { signUpLimits } from '../limits.js';
import { passwordRule } from '../password-rule.js';
import { check, confirm, type SignUp } from '../service.js';

let t: OpenTestDb;
let setup: SignUp;
let email: string;
let slug: string;
let serial = 0;
const entries: LogEntry[] = [];
const log = (entry: LogEntry) => entries.push(entry);

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());

beforeEach(() => {
  entries.length = 0;
  slug = `team-${++serial}`;
  email = slug + '@example.test';
  const webOrigin = 'https://learn.example.test';
  const signInId = crypto.randomUUID();
  const accounts: AdminAccounts = {
    ensureFor: async () => undefined,
    canSignIn: async () => true,
    passFor: async () => ({ signInId, signInPass: 'one-use-pass' }),
    firstPassword: {
      stateOf: async () => 'none',
      choose: async () => ({ ok: true }),
    },
    byCode: { offered: async () => true, open: async () => ({ ok: true }) },
  };
  setup = {
    accounts,
    webOrigin,
    mailer: fakeMailer(),
    limits: signUpLimits({}),
    password: passwordRule(accounts, webOrigin),
  };
});

async function requestCode() {
  const id = crypto.randomUUID();
  const code = '048231';
  await saveCompanySignUp(t.db, {
    id,
    email,
    slug,
    name: 'Training',
    lifetimeMs: 900_000,
    codeHash: await codeHash(id, code),
  });
  return { id, code };
}

const enter = (body: { id: string; code: string }) => check(t.db, setup, { body, log });
const companies = () =>
  t.db.select().from(schema.organisations).where(eq(schema.organisations.slug, slug));

it('includes the starter courses when an existing account opens its first LMS by code', async () => {
  setup.sampleCourses = [readyCourse('Welcome')];
  await enter(await requestCode());
  const [company] = await companies();
  const { courses } = schema;
  const rows = await t.db.select().from(courses).where(eq(courses.organisationId, company.id));
  expect(rows.map(({ title }) => title)).toEqual(['Welcome']);
});

it('makes no first LMS for an account after repeated guesses across requests', async () => {
  for (let attempt = 0; attempt < 2; attempt++) {
    const { id } = await requestCode();
    for (let n = 0; n < 5; n++) {
      await expect(enter({ id, code: '111111' })).rejects.toMatchObject({
        code: 'validation_failed',
      });
    }
  }
  expect(await enter(await requestCode())).toEqual({ existing: true });
  expect(await companies()).toEqual([]);
});

it('withholds a pass if the sign-in page is unavailable even when the account offers one', async () => {
  setup.password = passwordRule(
    {
      byCode: {
        offered: async () => {
          throw new Error('offline');
        },
        open: async () => ({ ok: true }),
      },
    },
    setup.webOrigin,
  );
  expect(await enter(await requestCode())).toEqual({ existing: true });
  expect(await companies()).toHaveLength(1);
});

it('lets a new admin finish after a failed account lookup without logging the address', async () => {
  const { id, code } = await requestCode();
  setup.accounts.canSignIn = async () => {
    throw new Error('Lookup failed for ' + email);
  };
  const answer = await enter({ id, code });
  if (!('proof' in answer)) {
    throw new Error('The new admin did not get a proof');
  }
  expect(await companies()).toEqual([]);
  setup.accounts.canSignIn = async () => false;
  const body = { id, proof: answer.proof, password: 'a long enough password' };
  expect(await confirm(t.db, setup, body, log)).toEqual({ ok: true });
  expect(await companies()).toHaveLength(1);
  expect(JSON.stringify(entries)).not.toContain(email);
});
