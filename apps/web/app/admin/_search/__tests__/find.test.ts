import { beforeEach, describe, expect, it, vi } from 'vitest';
import { aCourse, COURSE_ID } from '../../../../test/courses';
import { aGroup, GROUP_ID } from '../../../../test/groups';
import { aLibraryItem, LIBRARY_ITEM_ID, UPLOAD_COURSE_ID } from '../../../../test/library';
import { managerOfATeam, personWith } from '../../../../test/me';
import { aChild, aUnit } from '../../../../test/org-units';
import { aListedPerson, PERSON_ID } from '../../../../test/people';
import { callAdminApi } from '../../../_api/admin-call';
import { findEverywhere } from '../find';

vi.mock('../../../_api/admin-call', async (original) => ({
  ...(await original<object>()),
  callAdminApi: vi.fn(),
}));

const call = vi.mocked(callAdminApi);
/** Answers by the list that is asked; a list that is not named has nothing. */
function answers(lists: Record<string, object>): void {
  call.mockImplementation(async ({ path }) => {
    const list = path.split('?')[0] ?? '';
    return (lists[list] ?? { ok: true, data: { items: [], nextCursor: null } }) as never;
  });
}
const page = (items: unknown[], nextCursor: string | null = null) => ({
  ok: true,
  data: { items, nextCursor },
});
const asked = () => call.mock.calls.map(([{ path }]) => path.split('?')[0]);
const ADMIN = personWith('it_admin');

beforeEach(() => {
  call.mockReset();
  answers({});
});

describe('what the admin search asks', () => {
  it('is every list once, for a few of each', async () => {
    await findEverywhere(ADMIN, ' sales ');
    expect(asked()).toEqual([
      '/courses',
      '/people',
      '/groups',
      '/org-units',
      '/library-items',
      '/admin/notifications',
    ]);
    const [courses, people] = call.mock.calls.map(([{ path }]) => path);
    expect(courses).toBe('/courses?search=sales&limit=5');
    expect(people).toBe('/people?q=sales&limit=5');
    expect(call.mock.calls.at(-1)?.[0].query).toEqual({ search: 'sales', limit: '5' });
  });

  it.each([
    ['a creator', personWith('author'), ['/courses', '/library-items']],
    ['a manager of one team', managerOfATeam(), ['/people', '/org-units']],
    ['a learner', personWith(), []],
  ])('is for %s only what they may open', async (_, me, lists) => {
    await findEverywhere(me, 'sales');
    expect(asked()).toEqual(lists);
  });

  it.each(['', 's', ' s ', 7, null, 'x'.repeat(101), 'a\u0000b'])(
    'is nothing for %j',
    async (text) => {
      expect(await findEverywhere(ADMIN, text)).toEqual([]);
      expect(call).not.toHaveBeenCalled();
    },
  );
});

describe('what the admin search finds', () => {
  it('opens the page of each, with what tells it from another', async () => {
    const unit = aChild(aUnit({ name: 'Operations' }), { name: 'Harbour' });
    const sent = { id: 'n1', title: 'New course', state: 'scheduled', audience: { name: 'Sales' } };
    answers({
      '/courses': page([aCourse({ published: false, category: 'Selling' })]),
      '/people': page([aListedPerson(), aListedPerson({ displayName: null })]),
      '/groups': page([aGroup()]),
      '/org-units': page([unit]),
      '/library-items': page([aLibraryItem()]),
      '/admin/notifications': page([sent]),
    });
    const found = await findEverywhere(ADMIN, 'sales');
    const lines = found.flatMap(({ hits }) => hits.map(({ note, href }) => [note, href]));
    expect(lines).toEqual([
      ['Draft, Selling', `/admin/courses/${COURSE_ID}`],
      ['farid.haddad@example.org', `/admin/people/${PERSON_ID}`],
      [undefined, `/admin/people/${PERSON_ID}`],
      ['2 people', `/admin/people/groups/${GROUP_ID}`],
      ['Operations', `/admin/organisation?unit=${unit.id}`],
      ['Web page', `/admin/courses/library?q=Our+pricing+page&open=${LIBRARY_ITEM_ID}`],
      ['Scheduled, Sales', '/admin/settings/notifications?open=n1'],
    ]);
  });

  it('leads to the full list only where there is more', async () => {
    answers({
      '/courses': page([aCourse()], 'next'),
      '/people': page([aListedPerson()]),
      '/groups': page([aGroup()], 'next'),
    });
    const found = await findEverywhere(ADMIN, 'a b');
    expect(found.slice(0, 3).map(({ more }) => more)).toEqual([
      '/admin/courses?q=a+b',
      null,
      '/admin/people/groups?q=a+b',
    ]);
  });

  it('has an uploaded video once, with the courses', async () => {
    const upload = aLibraryItem({ id: UPLOAD_COURSE_ID, courseId: UPLOAD_COURSE_ID });
    answers({ '/library-items': page([upload, aLibraryItem()]) });
    const library = (await findEverywhere(ADMIN, 'pricing')).find(({ kind }) => kind === 'library');
    expect(library?.hits.map(({ id }) => id)).toEqual([LIBRARY_ITEM_ID]);
  });

  it('finds what is older than a page of uploaded videos', async () => {
    const upload = aLibraryItem({ id: UPLOAD_COURSE_ID, courseId: UPLOAD_COURSE_ID });
    call.mockImplementation(async ({ path }) => {
      const [list, query = ''] = path.split('?');
      const isFirst = !query.includes('cursor=');
      const library = isFirst ? page([upload], 'older') : page([aLibraryItem()]);
      return (list === '/library-items' ? library : page([])) as never;
    });
    const library = (await findEverywhere(ADMIN, 'pricing')).find(({ kind }) => kind === 'library');
    expect(library).toMatchObject({ hits: [{ id: LIBRARY_ITEM_ID }], more: null });
  });

  it('stops after a few pages of videos, and leads to the full list', async () => {
    const upload = aLibraryItem({ id: UPLOAD_COURSE_ID, courseId: UPLOAD_COURSE_ID });
    answers({ '/library-items': page([upload], 'older') });
    const library = (await findEverywhere(ADMIN, 'pricing')).find(({ kind }) => kind === 'library');
    expect(library).toMatchObject({ hits: [], more: '/admin/courses/library?q=pricing' });
    expect(asked().filter((list) => list === '/library-items')).toHaveLength(4);
  });

  it('leaves out a list the API refuses, and says which one failed', async () => {
    answers({
      '/people': { ok: false, kind: 'forbidden' },
      '/groups': { ok: false, kind: 'unavailable', reason: 'network' },
      '/courses': page([aCourse()]),
    });
    const found = await findEverywhere(ADMIN, 'sales');
    expect(found.map(({ kind }) => kind)).not.toContain('people');
    expect(found.filter(({ failed }) => failed).map(({ kind }) => kind)).toEqual(['groups']);
    expect(found[0]?.hits).toHaveLength(1);
  });
});
