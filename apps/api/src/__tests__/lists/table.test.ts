import { expect, it, vi } from 'vitest';
import { type ListedCompany } from './company.js';
import { answerOf, restOf } from './table.js';

const LIST = { route: '/made-up', who: 'admin' } as const;

/** An API whose answers have these cursors, one after the other. */
function companyWith(cursors: (string | null)[]): ListedCompany {
  const left = [...cursors];
  const call = () => {
    if (left.length === 0) {
      throw new Error('asked for more pages than there are');
    }
    const items = [{ id: String(cursors.length - left.length + 1) }];
    return Promise.resolve({ status: 200, body: { items, nextCursor: left.shift() } });
  };
  return { admin: { call } } as unknown as ListedCompany;
}

it('reads a list to its end', async () => {
  expect(await restOf(companyWith(['one', 'two', null]), LIST, {})).toEqual(['1', '2', '3']);
});

it('fails at once when a list gives a cursor again, instead of reading for ever', async () => {
  const again = restOf(companyWith(['one', 'two', 'one', 'two']), LIST, {});
  await expect(again).rejects.toThrow('/made-up gave the cursor "one" a second time');
});

it.each([
  ['/made-up', undefined, '/made-up'],
  ['/groups/:id/members', () => 'a', '/groups/a/members'],
  ['/courses/:courseId/questions/:questionId', () => ['a', 'b'], '/courses/a/questions/b'],
])('asks %s with the id of each part', async (route, of, address) => {
  const call = vi.fn().mockResolvedValue({ status: 200 });
  const company = { admin: { call } } as unknown as ListedCompany;
  await answerOf(company, { route, who: 'admin', of }, {});
  expect(call).toHaveBeenCalledWith('get', `${address}?`);
});
