import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type DeletedThings, seedDeletedThings } from './deleted-things.js';
import { asks } from './requests.js';
import {
  isRead,
  namesIn,
  openTwoOrganisations,
  type Reply,
  type TwoOrganisations,
} from './two-organisations.js';

// The caller is an admin whose organisation deleted a course of every kind. Whatever they ask, and
// whatever the API has next, those courses are gone: `requests.ts` has to name every route.

/** The audit log says what was deleted, and this list is where it comes back from. */
const TELLS = /^GET \/(audit-events|deleted-courses)/;
/** Kept for any id, also one of nothing. */
const FREE_ID = /context-policy$/;

let two: TwoOrganisations;
let deleted: DeletedThings;
let removedItem: string;
const before = new Map<string, Reply>();
/** Any id will do to see which things it names. */
const namesOf = (one: (typeof asks)[number]) =>
  namesIn(one, new Proxy({} as never, { get: () => 'id' }));
const reads = asks.filter((one) => isRead(one) && !TELLS.test(one.route));

beforeAll(async () => {
  two = await openTwoOrganisations(async (ask, db, org, mine) => {
    for (const one of reads) {
      before.set(one.label, await ask(one));
    }
    deleted = await seedDeletedThings(db, org, mine);
    ({ removedItem } = mine);
  });
});
afterAll(() => two.close());

it.each(reads)('reads the same as before there were any: $label', async (one) => {
  const { reply } = await two.ask(one);
  expect(reply).toEqual(before.get(one.label));
});

describe('a request that names a lesson taken out of its course', () => {
  const named = asks.filter((one) => !FREE_ID.test(one.route) && namesOf(one).includes('item'));

  it.each(named)('answers $label as for an id nobody has', async (one) => {
    const [gone, missing] = [
      await two.askNaming(one, { item: removedItem }),
      await two.askNaming(one, { item: randomUUID() }),
    ];
    expect(gone.reply).toEqual(missing.reply);
  });
});

describe('a request that names a deleted course, or something in it', () => {
  const NAMES: Record<keyof DeletedThings, true> = {
    course: true,
    dividedCourse: true,
    videoCourse: true,
    ltiCourse: true,
    playedCourse: true,
    playedVideo: true,
    module: true,
    item: true,
    pageItem: true,
    page: true,
    pagePicture: true,
    itemPicture: true,
    video: true,
  };
  const isDeleted = (name: string): name is keyof DeletedThings => Object.hasOwn(NAMES, name);
  const named = asks
    .filter(({ route }) => !FREE_ID.test(route))
    .flatMap((one) =>
      namesOf(one)
        .filter(isDeleted)
        .map((name) => ({ ...one, name })),
    );

  it('there are such requests', () => {
    expect(new Set(named.map(({ name }) => name))).toEqual(new Set(Object.keys(NAMES)));
  });

  it.each(named)('answers $label as for an id nobody has: $name', async ({ name, ...one }) => {
    const [gone, missing] = [
      await two.askNaming(one, { [name]: deleted[name] }),
      await two.askNaming(one, { [name]: randomUUID() }),
    ];
    expect(gone.reply).toEqual(missing.reply);
  });
});
