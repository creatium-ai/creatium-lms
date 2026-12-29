import { ImportResponse } from '@open-lms/contracts';
import { schema } from '@open-lms/db';
import {
  openRealPostgres,
  seedOrganisation,
  seedUnit,
  type OpenTestDb,
  type RealPostgres,
} from '@open-lms/db/testing';
import { and, eq } from 'drizzle-orm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { meetAt, POSTGRES_URL, statusesOf } from '../../__tests__/at-once.js';
import { seedPrincipal } from '../../__tests__/people.js';
import { signedInAs, testApp } from '../../__tests__/test-app.js';
import { inviteSetup } from '../../invites/setup.js';
import { registerPeopleRoutes } from '../people.js';

const { auditEvents, orgUnitMembers, roleAssignments, users } = schema;
const EMAIL = 'same-person@example.test';

it.runIf(process.env.CI)('has a real Postgres to run on in CI', () => {
  expect(POSTGRES_URL).toBeTruthy();
});

async function expectImported(
  db: RealPostgres['db'],
  organisationId: string,
  orgUnitId: string,
  actorId: string,
) {
  const people = await db
    .select()
    .from(users)
    .where(and(eq(users.organisationId, organisationId), eq(users.email, EMAIL)));
  expect(people).toHaveLength(1);
  const [{ id: personId }] = people;
  const team = await db.select().from(orgUnitMembers).where(eq(orgUnitMembers.userId, personId));
  expect(team).toEqual([expect.objectContaining({ orgUnitId, source: 'manual' })]);
  const roles = await db.select().from(roleAssignments).where(eq(roleAssignments.userId, personId));
  expect(roles).toEqual([expect.objectContaining({ organisationId, role: 'admin' })]);
  const audit = await db
    .select()
    .from(auditEvents)
    .where(eq(auditEvents.organisationId, organisationId));
  const aboutPerson = audit.filter(({ targetId }) => targetId === personId);
  expect(aboutPerson.map(({ action }) => action).sort()).toEqual([
    'person.created',
    'role.given',
    'unit.member_added',
  ]);
  expect(audit.filter(({ action }) => action === 'person.imported')).toEqual([
    expect.objectContaining({
      actorId,
      targetId: organisationId,
      details: { added: '1', existing: '0' },
    }),
  ]);
  return personId;
}

describe.skipIf(!POSTGRES_URL)(
  'two imports giving the same person a role',
  { timeout: 60_000 },
  () => {
    let real: RealPostgres;
    beforeAll(async () => {
      real = await openRealPostgres(POSTGRES_URL ?? '', 'import_codes_at_once');
      vi.stubEnv('REQUIRE_ADMIN_MFA', 'true');
    });
    afterAll(async () => {
      vi.unstubAllEnvs();
      await real?.close();
    });

    it('writes the person, team and audit once and asks for setup once', async () => {
      const fixture: OpenTestDb = { db: real.db as unknown as OpenTestDb['db'], close: real.close };
      const organisationId = await seedOrganisation(fixture.db);
      const unit = await seedUnit(fixture.db, organisationId, { name: 'Support' });
      const callers = await Promise.all(
        [0, 1].map(() => seedPrincipal(fixture, organisationId, 'it_admin')),
      );
      const turnOn = vi.fn(async () => 'asked' as const);
      const ensureFor = vi.fn(async () => undefined);
      const setup = inviteSetup({
        accounts: { ensureFor, codeLater: { serverRole: 'fake-admin', turnOn } },
      });

      const send = (caller: (typeof callers)[number], email: string) => () => {
        const { app } = testApp(
          (api) => registerPeopleRoutes(api, () => real.db, setup),
          signedInAs(caller),
        );
        return request(app)
          .post('/people/import')
          .type('text/csv')
          .send(`email,name,team,role\n${email},Imported person,Support,Admin`);
      };
      const answers = await meetAt(real, 'users', [
        send(callers[0], EMAIL.toUpperCase()),
        send(callers[1], EMAIL),
      ]);
      expect(statusesOf(answers)).toEqual([200, 200]);
      const results = answers.map(({ body }) => ImportResponse.parse(body));
      expect(results.map(({ added, existing }) => [added, existing]).sort()).toEqual([
        [0, 1],
        [1, 0],
      ]);
      const winner = results.findIndex(({ added }) => added === 1);
      const personId = await expectImported(real.db, organisationId, unit, callers[winner].id);
      expect(turnOn).toHaveBeenCalledExactlyOnceWith({ personId, email: EMAIL, signInId: null });
      expect(ensureFor).not.toHaveBeenCalled();
    });
  },
);
