import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { RULES } from '../../company-policies/__tests__/seeds.js';
import { seedActor } from '../../__tests__/people.js';
import { openTestDb, seedOrganisation, type TestDb } from '../../__tests__/test-db.js';
import { auditEvents } from '../../schema.js';
import { countUnopened } from '../../notifications/index.js';
import {
  closeMessageReport,
  countMessageReports,
  deleteMyMessage,
  getMessageSettings,
  LINES_BEFORE,
  listMessageReports,
  reportMessage,
  updateMessageSettings,
} from '../index.js';
import { company, wrote } from './seeds.js';

let db: TestDb;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ db, close } = await openTestDb());
});
afterAll(() => close());

async function talk() {
  const c = await company(db);
  const admin = await seedActor(db, c.organisationId, 'it_admin');
  const [ana, ben] = [await c.person('Ana Ruiz'), await c.person('Ben Ode')];
  await c.together(ana, ben);
  return { c, admin, ana, ben };
}
const logOf = (organisationId: string) =>
  db.select().from(auditEvents).where(eq(auditEvents.organisationId, organisationId));

describe('a report', () => {
  it('gives the admin the message and the few before it, and nothing else', async () => {
    const { admin, ana, ben } = await talk();
    for (let i = 0; i <= LINES_BEFORE + 1; i += 1) {
      await wrote(db, i % 2 ? ben : ana, i % 2 ? ana : ben, `Line ${i}`);
    }
    const bad = await wrote(db, ben, ana, 'Bad words');
    await wrote(db, ben, ana, 'After it');
    expect(await listMessageReports(db, admin)).toEqual([]);
    const given = { conversationId: bad.conversationId, messageId: bad.id };
    expect(await reportMessage(db, ana, given)).toBe('reported');
    expect(await reportMessage(db, ana, given)).toBe('reported');

    const [report, ...more] = await listMessageReports(db, admin);
    expect(more).toEqual([]);
    expect(report).toMatchObject({
      reporter: { id: ana.id, name: 'Ana Ruiz' },
      about: { id: ben.id, name: 'Ben Ode' },
    });
    const texts = report.lines.map(({ text }) => text);
    expect(texts).toEqual(['Line 2', 'Line 3', 'Line 4', 'Line 5', 'Line 6', 'Bad words']);
    expect(report.lines.at(-1)?.byReporter).toBe(false);
  });

  it('keeps its copy when the sender deletes the message', async () => {
    const { admin, ana, ben } = await talk();
    const bad = await wrote(db, ben, ana, 'Bad words');
    const given = { conversationId: bad.conversationId, messageId: bad.id };
    await reportMessage(db, ana, given);
    await deleteMyMessage(db, ben, given);
    expect((await listMessageReports(db, admin))[0].lines).toMatchObject([{ text: 'Bad words' }]);
  });

  it('is only for what the other one wrote, by one of the two', async () => {
    const { c, admin, ana, ben } = await talk();
    const bad = await wrote(db, ben, ana, 'Bad words');
    const given = { conversationId: bad.conversationId, messageId: bad.id };
    expect(await reportMessage(db, ben, given)).toBe('not_found');
    expect(await reportMessage(db, await c.person(), given)).toBe('not_found');
    expect(await countMessageReports(db, admin)).toBe(0);
  });

  it('about an admin is shown to the other admins alone', async () => {
    const { c, admin, ana } = await talk();
    const other = await seedActor(db, c.organisationId, 'it_admin');
    await c.together(admin, ana);
    const bad = await wrote(db, admin, ana, 'Bad words');
    await reportMessage(db, ana, { conversationId: bad.conversationId, messageId: bad.id });
    expect(await listMessageReports(db, admin)).toEqual([]);
    const [report] = await listMessageReports(db, other);
    expect(await closeMessageReport(db, admin, RULES, report.id)).toBe('not_found');
    expect(await closeMessageReport(db, other, RULES, report.id)).toBe('closed');
  });

  it('is closed by an admin of this company, and the log names nobody', async () => {
    const { c, admin, ana, ben } = await talk();
    const bad = await wrote(db, ben, ana, 'Bad words');
    await reportMessage(db, ana, { conversationId: bad.conversationId, messageId: bad.id });
    const [{ id }] = await listMessageReports(db, admin);
    const stranger = await seedActor(db, await seedOrganisation(db), 'it_admin');
    const author = await seedActor(db, c.organisationId, 'author');
    expect(await listMessageReports(db, stranger)).toEqual([]);
    expect(await closeMessageReport(db, stranger, RULES, id)).toBe('not_found');
    expect(await closeMessageReport(db, author, RULES, id)).toBe('not_allowed');
    expect(await closeMessageReport(db, admin, RULES, id)).toBe('closed');
    expect(await listMessageReports(db, admin)).toEqual([]);
    const closed = (await logOf(c.organisationId)).filter(
      ({ action }) => action === 'messages.report_closed',
    );
    expect(closed).toHaveLength(1);
    expect(JSON.stringify(closed)).not.toMatch(new RegExp(`${ana.id}|${ben.id}|Bad words`));
  });
});

describe('reading reports', () => {
  it('is in the log, and names nobody', async () => {
    const { c, admin, ana, ben } = await talk();
    const read = async () =>
      (await logOf(c.organisationId)).filter(({ action }) => action === 'messages.reports_read');
    await listMessageReports(db, admin);
    expect(await read()).toEqual([]);
    const bad = await wrote(db, ben, ana, 'Bad words');
    await reportMessage(db, ana, { conversationId: bad.conversationId, messageId: bad.id });
    await listMessageReports(db, admin);
    const log = await read();
    expect(log).toMatchObject([{ actorId: admin.id, targetId: c.organisationId, details: {} }]);
    expect(JSON.stringify(log)).not.toMatch(new RegExp(`${ana.id}|${ben.id}|${bad.id}|Bad words`));
  });
});

describe('the switch of the company', () => {
  it('is off at first, and only somebody who runs the LMS turns it', async () => {
    const org = await seedOrganisation(db);
    const [admin, author] = [
      await seedActor(db, org, 'it_admin'),
      await seedActor(db, org, 'author'),
    ];
    const on = { enabled: true, version: 0 };
    expect(await getMessageSettings(db, org)).toEqual({ enabled: false, version: 0 });
    expect(await updateMessageSettings(db, author, RULES, on)).toEqual({ status: 'not_allowed' });
    const settings = { enabled: true, version: 1 };
    const updated = { status: 'updated', settings };
    expect(await updateMessageSettings(db, admin, RULES, on)).toEqual(updated);
    // The same again, after a lost answer.
    expect(await updateMessageSettings(db, admin, RULES, on)).toEqual(updated);
    const stale = { enabled: false, version: 0 };
    expect(await updateMessageSettings(db, admin, RULES, stale)).toEqual({ status: 'conflict' });
    expect((await logOf(org)).map(({ action }) => action)).toEqual(['messages.turned_on']);
  });

  it('takes the notices away when it goes off, and keeps what was written', async () => {
    const { c, admin, ana, ben } = await talk();
    const bad = await wrote(db, ben, ana, 'Kept');
    await reportMessage(db, ana, { conversationId: bad.conversationId, messageId: bad.id });
    await updateMessageSettings(db, admin, RULES, { enabled: false, version: 1 });
    expect(await countUnopened(db, ana)).toBe(0);
    expect(await countMessageReports(db, admin)).toBe(1);
    expect(await getMessageSettings(db, c.organisationId)).toEqual({ enabled: false, version: 2 });
  });
});
