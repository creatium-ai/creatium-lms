import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pageOf, seedEvent } from '../../__tests__/audit-log.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from '../../__tests__/test-db.js';
import { countAuditEvents, type AuditFilter } from '../index.js';

let t: OpenTestDb;
let org: string;
const ACTOR = crypto.randomUUID();
const SUBJECT = { type: 'group', id: crypto.randomUUID() };
const at = (minute: number) => `2026-12-01T10:${minute}:00.000000Z`;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  const other = await seedOrganisation(t.db);
  for (const organisation of [org, other]) {
    await seedEvent(t.db, organisation, { at: at(11), actorId: ACTOR, action: 'role.given' });
    await seedEvent(t.db, organisation, { at: at(12), actorType: 'scim_token' });
    await seedEvent(t.db, organisation, { at: at(13), actorId: ACTOR, action: 'role.removed' });
    await seedEvent(t.db, organisation, {
      at: at(14),
      targetType: SUBJECT.type,
      targetId: SUBJECT.id,
      action: 'group.updated',
    });
  }
});
afterAll(() => t.close());

const FILTERS: [string, Omit<AuditFilter, 'limit'>, number][] = [
  ['no filter', {}, 4],
  ['who did it', { actorId: ACTOR }, 2],
  ['the directory', { actorType: 'scim_token' }, 1],
  ['what it was done to', { subject: SUBJECT }, 1],
  ['one action', { actions: ['role.given'] }, 1],
  [
    'several actions, one of them twice',
    { actions: ['role.given', 'role.removed', 'role.given'] },
    2,
  ],
  ['a time', { from: at(12), to: at(14) }, 2],
  ['nothing that is there', { actorId: crypto.randomUUID() }, 0],
];

describe('how many records there are', () => {
  it.each(FILTERS)(
    'is what the list has for %s, of this organisation only',
    async (_, filter, n) => {
      expect((await pageOf(t.db, org, { ...filter, limit: 100 })).events).toHaveLength(n);
      expect(await countAuditEvents(t.db, org, { ...filter, limit: 1 })).toBe(n);
    },
  );

  it('is the same on a later page', async () => {
    const { next } = await pageOf(t.db, org, { limit: 3 });
    expect(next).not.toBeNull();
    expect(await countAuditEvents(t.db, org, { limit: 3, after: next ?? undefined })).toBe(4);
  });

  it('leaves the time limit of the connection as it was', async () => {
    await countAuditEvents(t.db, org, { limit: 1 });
    const { rows } = (await t.db.execute(
      sql`select current_setting('statement_timeout') as setting`,
    )) as unknown as { rows: { setting: string }[] };
    expect(rows[0].setting).toBe('0');
  });
});
