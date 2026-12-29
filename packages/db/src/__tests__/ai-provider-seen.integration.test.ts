import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  findAiKey,
  removeAiProvider,
  saveAiProvider,
  type AiProviderInput,
} from '../ai-provider.js';
import { type PeopleActor } from '../people/types.js';
import { pageOf } from './audit-log.js';
import { policy, seedActor } from './people.js';
import { openTestDb, seedOrganisation, type OpenTestDb } from './test-db.js';

const access = policy('roles');
let t: OpenTestDb;
let org: string;
let admin: PeopleActor;

beforeAll(async () => {
  t = await openTestDb();
});
afterAll(() => t.close());
beforeEach(async () => {
  org = await seedOrganisation(t.db);
  admin = await seedActor(t.db, org, 'it_admin');
});

const key = (lastFour: string) => ({ sealedKey: `sealed-${lastFour}`, sealedWith: 'k1', lastFour });
const save = (input: Partial<AiProviderInput> = {}) =>
  saveAiProvider(t.db, admin, access, {
    provider: 'openai',
    model: 'm1',
    endpoint: null,
    ...input,
  });
const remove = (seenChangedAt?: Date | null) =>
  removeAiProvider(t.db, admin, access, 'openai', seenChangedAt);
const stored = () => findAiKey(t.db, org, 'openai');
/** The time of the last change, read as a page reads it: written out and back. */
const changedAt = async () => new Date((await stored())?.changedAt.toISOString() ?? '');
const records = async () => (await pageOf(t.db, org)).events.length;

async function movedOn(): Promise<Date> {
  await save({ key: key('0001') });
  const seen = await changedAt();
  // Two changes need two times to tell apart.
  await new Promise((resolve) => setTimeout(resolve, 5));
  await save({ model: 'm2', key: key('0002') });
  return seen;
}

describe('a key someone else replaced since it was seen', () => {
  it('is not replaced, given another model or removed', async () => {
    const seenChangedAt = await movedOn();
    const before = [await stored(), await records()];
    expect(await save({ key: key('0003'), seenChangedAt })).toBe('moved');
    expect(await save({ model: 'm3', seenChangedAt })).toBe('moved');
    expect(await remove(seenChangedAt)).toBe('moved');
    expect([await stored(), await records()]).toEqual(before);
  });

  it('is not replaced by the same key either: nobody is told which one is there', async () => {
    const seenChangedAt = await movedOn();
    expect(await save({ model: 'm2', key: key('0002'), seenChangedAt })).toBe('moved');
  });

  it('takes the model it has already as done', async () => {
    const seenChangedAt = await movedOn();
    expect(await save({ model: 'm2', seenChangedAt })).toBe('saved');
  });
});

describe('a key where the page saw none, or none where it saw one', () => {
  it('is not replaced or removed by a page that saw none', async () => {
    await save({ key: key('0001') });
    expect(await save({ key: key('0002'), seenChangedAt: null })).toBe('moved');
    expect(await remove(null)).toBe('moved');
    expect(await stored()).toMatchObject({ lastFour: '0001' });
  });

  it('is not put back by a page that saw the one that was removed', async () => {
    await save({ key: key('0001') });
    const seenChangedAt = await changedAt();
    await remove();
    expect(await save({ key: key('0002'), seenChangedAt })).toBe('moved');
    expect(await remove(seenChangedAt)).toBe('not_found');
    expect(await stored()).toBeUndefined();
  });
});

describe('a key that is as it was seen', () => {
  it('is added, changed and removed', async () => {
    expect(await save({ key: key('0001'), seenChangedAt: null })).toBe('saved');
    expect(await save({ model: 'm2', seenChangedAt: await changedAt() })).toBe('saved');
    expect(await remove(await changedAt())).toBe('done');
  });

  it('is changed without a comparison for a sender who says nothing', async () => {
    await movedOn();
    expect(await save({ key: key('0003') })).toBe('saved');
    expect(await remove()).toBe('done');
  });
});
