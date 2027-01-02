import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PDF_BYTES } from '../../__tests__/prior-learning-seeds.js';
import {
  openTestDb,
  seedOrganisation,
  seedPerson,
  seedUnit,
  type OpenTestDb,
} from '../../__tests__/test-db.js';
import { companyStorageBytes } from '../../company-storage.js';
import {
  auditEvents,
  courseCertificates,
  enrolments,
  learnerSkillLevels,
  organisations,
  priorLearningFiles,
  users,
} from '../../schema.js';
import { wholeOrganisation, type UnitScope } from '../../unit-scope.js';
import { addPriorLearning, keepPriorLearningFile, removePriorLearning } from '../change.js';
import {
  listPriorLearning,
  listPriorLearningOf,
  readPriorLearningFile,
  readPriorLearningFileOf,
} from '../read.js';
import { reviewPriorLearning } from '../review.js';

let t: OpenTestDb;
let org: string;
let learner: string;
let reviewer: string;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  learner = await seedPerson(t.db, org);
  reviewer = await seedPerson(t.db, org);
});

const LINK = 'https://example.org/c/1';
const actor = (id: string) => ({ id, organisationId: org, requestId: null });
const owner = (userId = learner) => ({ organisationId: org, userId });
const certificate = { title: 'First aid', issuer: 'Northwind Training', issuedOn: '2026-03-01' };

async function add(link: string | null = LINK, most = 50): Promise<string> {
  const input = { ...certificate, expiresOn: null, link };
  const id = await addPriorLearning(t.db, actor(learner), input, most);
  if (id === undefined) {
    throw new Error('There is no room');
  }
  return id;
}
const keep = (id: string, { by = learner, bytes = PDF_BYTES, most = 1000 } = {}) =>
  keepPriorLearningFile(t.db, actor(by), id, { contentType: 'application/pdf', bytes, most });
const review = (
  id: string,
  revision: number,
  { by = reviewer, scope = wholeOrganisation(org) }: { by?: string; scope?: UnitScope } = {},
) =>
  reviewPriorLearning(t.db, actor(by), {
    scope,
    userId: learner,
    id,
    revision,
    decision: 'accept',
  });
const mine = () => listPriorLearning(t.db, owner(), 50);

describe('learning from elsewhere', () => {
  it('is accepted without a course, a certificate of ours or a skill level', async () => {
    const id = await add();
    expect(await keep(id)).toBe('saved');
    expect(await review(id, 2)).toBe('saved');
    expect(await mine()).toMatchObject([
      {
        ...certificate,
        state: 'accepted',
        revision: 3,
        reviewedAt: expect.any(Date),
        file: { type: 'application/pdf', bytes: PDF_BYTES.length },
      },
    ]);
    for (const table of [enrolments, courseCertificates, learnerSkillLevels]) {
      expect(await t.db.$count(table, eq(table.organisationId, org))).toBe(0);
    }
    const log = await t.db.select().from(auditEvents).where(eq(auditEvents.organisationId, org));
    expect(log.map(({ action, details }) => [action, details]).sort()).toEqual([
      ['person.prior_learning_accepted', { priorLearningId: id }],
      ['person.prior_learning_added', { priorLearningId: id }],
      ['person.prior_learning_file_added', { priorLearningId: id }],
    ]);
  });

  it('is accepted only with something to look at', async () => {
    const id = await add(null);
    expect(await review(id, 1)).toBe('no_proof');
    await keep(id);
    expect(await review(id, 2)).toBe('saved');
  });

  it('refuses a review of what has changed since', async () => {
    const id = await add();
    await keep(id);
    expect(await review(id, 1)).toBe('changed');
    expect(await mine()).toMatchObject([{ state: 'waiting', reviewedAt: null }]);
  });

  it('is never reviewed by its own person, or by somebody who does not reach them', async () => {
    const id = await add();
    expect(await review(id, 1, { by: learner })).toBe('own');
    const team = await seedUnit(t.db, org);
    const scope = { organisationId: org, units: [team] };
    expect(await review(id, 1, { scope })).toBe('not_found');
    expect(await listPriorLearningOf(t.db, scope, learner, 50)).toBeUndefined();
    await keep(id);
    expect(await readPriorLearningFileOf(t.db, scope, { userId: learner, id })).toBeUndefined();
  });

  it('stays as it was accepted, and goes with its file before that', async () => {
    const accepted = await add();
    await review(accepted, 1);
    expect(await removePriorLearning(t.db, actor(learner), accepted)).toBe('reviewed');
    expect(await keep(accepted)).toBe('reviewed');

    const other = await add();
    await keep(other);
    expect(await removePriorLearning(t.db, actor(reviewer), other)).toBe('not_found');
    expect(await removePriorLearning(t.db, actor(learner), other)).toBe('saved');
    expect(await readPriorLearningFile(t.db, { ...owner(), id: other })).toBeUndefined();
    expect(await removePriorLearning(t.db, actor(learner), randomUUID())).toBe('not_found');
  });
});

describe('the files', () => {
  it('belong to one person', async () => {
    const id = await add();
    expect(await keep(id, { by: reviewer })).toBe('not_found');
    await keep(id);
    const file = await readPriorLearningFile(t.db, { ...owner(), id });
    expect(file).toEqual({ contentType: 'application/pdf', bytes: PDF_BYTES });
    expect(await readPriorLearningFile(t.db, { ...owner(reviewer), id })).toBeUndefined();
  });

  it('have one limit together, and a new one takes the room of the old', async () => {
    const [first, second] = [await add(), await add()];
    const most = PDF_BYTES.length + 1;
    expect(await keep(first, { most })).toBe('saved');
    expect(await keep(first, { most })).toBe('saved');
    expect(await keep(second, { most })).toBe('full');
    const [used] = await t.db
      .select({ bytes: companyStorageBytes })
      .from(organisations)
      .where(eq(organisations.id, org));
    expect(Number(used.bytes)).toBe(PDF_BYTES.length);
  });

  it('go with their person', async () => {
    await keep(await add());
    await t.db.delete(users).where(eq(users.id, learner));
    expect(await t.db.$count(priorLearningFiles, eq(priorLearningFiles.userId, learner))).toBe(0);
  });
});

it('takes no more than the limit of one person', async () => {
  await add(LINK, 1);
  await expect(add(LINK, 1)).rejects.toThrow('no room');
});
