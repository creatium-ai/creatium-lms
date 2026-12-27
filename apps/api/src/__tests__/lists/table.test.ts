import { expect, it } from 'vitest';
import { type ListedCompany } from './company.js';
import { restOf } from './table.js';

/** An API whose answers have these cursors, one after the other. */
function companyWith(cursors: (string | null)[]): ListedCompany {
  const left = [...cursors];
  const call = () => {
    if (left.length === 0) {
      throw new Error('asked for more pages than there are');
    }
    return Promise.resolve({ status: 200, body: { items: [], nextCursor: left.shift() } });
  };
  return { admin: { call } } as unknown as ListedCompany;
}
const LIST = { route: '/made-up', who: 'admin' } as const;

it('reads a list to its end', async () => {
  expect(await restOf(companyWith(['one', 'two', null]), LIST, {})).toEqual([]);
});

it('fails at once when a list gives a cursor again, instead of reading for ever', async () => {
  const again = restOf(companyWith(['one', 'two', 'one', 'two']), LIST, {});
  await expect(again).rejects.toThrow('/made-up gave the cursor "one" a second time');
});
