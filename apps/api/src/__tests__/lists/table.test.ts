import { expect, it, vi } from 'vitest';
import { type ListedCompany } from './company.js';
import { answerOf, LISTS, pageOf, restOf } from './table.js';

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

it('reads each job list with its own rows and cursor', async () => {
  const body = {
    people: [{ id: 'member' }],
    targets: [{ skillId: 'skill' }],
    nextCursor: 'more-people',
    nextTargetCursor: 'more-targets',
  };
  const call = vi.fn().mockResolvedValue({ status: 200, body });
  const company = { admin: { call }, job: 'job' } as unknown as ListedCompany;
  const people = LISTS.find((list) => list.rows === 'people')!;
  const targets = LISTS.find((list) => list.rows === 'targets')!;
  expect(await pageOf(company, people, { cursor: 'a' })).toMatchObject({
    ids: ['member'],
    next: 'more-people',
  });
  expect(call).toHaveBeenLastCalledWith('get', '/job-roles/job?cursor=a');
  expect(await pageOf(company, targets, { cursor: 'b' })).toMatchObject({
    ids: ['skill'],
    next: 'more-targets',
  });
  expect(call).toHaveBeenLastCalledWith('get', '/job-roles/job?targetCursor=b');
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
