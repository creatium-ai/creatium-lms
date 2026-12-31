import { eq, sql } from 'drizzle-orm';
import { getTableConfig } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asWritten,
  openTestDb,
  reasonOf,
  seedOrganisation,
  seedPerson,
  type OpenTestDb,
} from './test-db.js';
import { recordAudit, type AuditActor, type AuditEvent } from '../audit.js';
import * as schema from '../schema.js';

const { auditEvents, organisations, users } = schema;
let t: OpenTestDb;
let org: string;
let actor: AuditActor;
let target: string;

beforeAll(async () => {
  t = await openTestDb();
  org = await seedOrganisation(t.db);
  actor = { id: await seedPerson(t.db, org), organisationId: org, requestId: 'req-1' };
  target = await seedPerson(t.db, org);
});

afterAll(async () => {
  await t.close();
});

const record = (event: AuditEvent, by: AuditActor = actor) =>
  t.db.transaction((tx) => recordAudit(tx, by, event));
const eventsAbout = (targetId: string) =>
  t.db.select().from(auditEvents).where(eq(auditEvents.targetId, targetId)).orderBy(asWritten);

describe('recordAudit', () => {
  it('writes who did what to whom, in which organisation and request, and when', async () => {
    const person = await seedPerson(t.db, org);

    await record({ action: 'role.given', targetId: person, details: { role: 'author' } });

    const [event] = await eventsAbout(person);
    expect(event).toMatchObject({
      organisationId: org,
      actorType: 'person',
      actorId: actor.id,
      action: 'role.given',
      targetType: 'person',
      targetId: person,
      details: { role: 'author' },
      requestId: 'req-1',
    });
    expect(Date.now() - event.createdAt.getTime()).toBeLessThan(60_000);
  });

  it('records the system as an empty actor and request', async () => {
    const person = await seedPerson(t.db, org);
    const system: AuditActor = { id: null, organisationId: org, requestId: null };

    await record({ action: 'person.deactivated', targetId: person, details: {} }, system);

    expect(await eventsAbout(person)).toMatchObject([{ actorId: null, requestId: null }]);
  });
});

describe('audit failures', () => {
  it('undoes the change when its record cannot be written', async () => {
    const person = await seedPerson(t.db, org, { displayName: 'Before' });
    const elsewhere: AuditActor = { ...actor, organisationId: crypto.randomUUID() };

    const failed = t.db.transaction(async (tx) => {
      await tx.update(users).set({ displayName: 'After' }).where(eq(users.id, person));
      await recordAudit(tx, elsewhere, {
        action: 'person.updated',
        targetId: person,
        details: { changed: ['displayName'] },
      });
    });

    await expect(failed).rejects.toThrow();
    const [row] = await t.db.select().from(users).where(eq(users.id, person));
    expect(row.displayName).toBe('Before');
  });
});

const created = 'person.created';
const appendOnly = 'append-only';
describe('an audit record', () => {
  const written = async () => {
    await record({ action: created, targetId: target, details: {} });
    const [event] = await eventsAbout(target);
    return event.id;
  };

  it('cannot be changed', async () => {
    const id = await written();
    const change = t.db.update(auditEvents).set({ action: 'x' }).where(eq(auditEvents.id, id));
    expect(await reasonOf(change)).toContain(appendOnly);
  });

  it('cannot be removed', async () => {
    const id = await written();
    const removal = t.db.delete(auditEvents).where(eq(auditEvents.id, id));
    expect(await reasonOf(removal)).toContain(appendOnly);
    expect(await t.db.select().from(auditEvents).where(eq(auditEvents.id, id))).toHaveLength(1);
  });

  it('cannot be emptied out with the table', async () => {
    await written();
    expect(await reasonOf(t.db.execute(sql`truncate audit_events`))).toContain(appendOnly);
  });
});

describe('audit retention', () => {
  it('stays when the person it is about is removed', async () => {
    const person = await seedPerson(t.db, org);
    await record({ action: created, targetId: person, details: {} });

    await t.db.delete(users).where(eq(users.id, person));

    expect(await eventsAbout(person)).toHaveLength(1);
  });

  it('goes only when its whole organisation is removed', async () => {
    const doomed = await seedOrganisation(t.db);
    const person = await seedPerson(t.db, doomed);
    const by: AuditActor = { id: null, organisationId: doomed, requestId: null };
    await record({ action: created, targetId: person, details: {} }, by);

    await t.db.delete(organisations).where(eq(organisations.id, doomed));

    expect(await eventsAbout(person)).toEqual([]);
  });
});

describe('the audit table', () => {
  const indexes = getTableConfig(auditEvents).indexes.map((index) => ({
    name: index.config.name,
    columns: index.config.columns.map((column) => ('name' in column ? column.name : 'sql')),
  }));

  it('is indexed for newest first inside one organisation', () => {
    expect(indexes).toContainEqual({
      name: 'audit_events_org_newest',
      columns: ['organisation_id', 'created_at', 'id'],
    });
  });

  it('is indexed for everything about one target, newest first', () => {
    expect(indexes).toContainEqual({
      name: 'audit_events_org_target',
      columns: ['organisation_id', 'target_type', 'target_id', 'created_at', 'id'],
    });
  });
});

describe('the audit table with thousands of records', () => {
  const planOf = async (query: ReturnType<typeof sql>) =>
    JSON.stringify((await t.db.execute(sql`explain ${query}`)).rows);

  beforeAll(async () => {
    await t.db.execute(
      sql`insert into audit_events (organisation_id, action, target_type, target_id, created_at)
            select ${org}, 'person.updated', 'person',
              case when g % 100 = 0 then ${target}::uuid else gen_random_uuid() end,
              now() - g * interval '1 second'
            from generate_series(1, 5000) g`,
    );
    await t.db.execute(sql`analyze audit_events`);
  });

  it('reads the newest of an organisation in index order, without sorting', async () => {
    const plan = await planOf(
      sql`select * from audit_events where organisation_id = ${org}
            order by created_at desc, id desc limit 50`,
    );
    expect(plan).toContain('audit_events_org_newest');
    expect(plan).not.toContain('Sort');
  });

  it('reads everything about one target in index order, without sorting', async () => {
    const plan = await planOf(
      sql`select * from audit_events
            where organisation_id = ${org} and target_type = 'person' and target_id = ${target}
            order by created_at desc, id desc limit 50`,
    );
    expect(plan).toContain('audit_events_org_target');
    expect(plan).not.toContain('Sort');
  });
});
