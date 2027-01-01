import { beforeEach, expect, it, vi } from 'vitest';
import { fetchCatalog } from '../../../../_api/course-catalog';
import { GET } from '../route';

vi.mock('../../../../_api/course-catalog', () => ({ fetchCatalog: vi.fn() }));
vi.mock('../../../learner-route', () => ({
  learnerRoute: (ask: (input: object, request: Request) => unknown) => (request: Request) =>
    ask({}, request),
}));

const ask = GET as unknown as (request: Request) => unknown;

beforeEach(() => vi.mocked(fetchCatalog).mockReset());

// A page that was open before codes came reads each course strictly.
it.each([
  ['?cursor=next&codes=true', true],
  ['?cursor=next', false],
])('asks for courses with a code only when the page does: %s', async (query, codes) => {
  await ask(new Request(`https://lms.example.test/learner-api/me/catalog${query}`));
  expect(fetchCatalog).toHaveBeenCalledExactlyOnceWith('next', codes);
});
