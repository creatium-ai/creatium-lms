import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { anId } from '../../../../../../test/org-units';
import { namesBefore, pageOf } from '../../../../../../test/pages';
import { pickFromLaterPage } from '../../../../../../test/picker';
import { renderInTheme } from '../../../../../../test/render';
import { findAudiencesAction } from '../../_actions/actions';
import type { Audience, AudiencePlaces } from '../../_actions/assign';
import { AudiencePicker } from '../AudiencePicker';
import { useAudiencePages } from '../useAudiencePages';

vi.mock('../../_actions/actions', () => ({ findAudiencesAction: vi.fn() }));

const targetName = 'Sales';
const group = (name: string): Audience => ({ kind: 'group', id: anId(), name, memberCount: 1 });
const unit = (name: string, unitKind: 'team' | 'division'): Audience => ({
  kind: 'unit',
  id: anId(),
  name,
  unitKind,
  path: '',
});
const team = (name: string) => unit(name, 'team');
const division = (name: string) => unit(name, 'division');
const request = () => ({ query: '', pageSize: 20, signal: new AbortController().signal });
const action = vi.mocked(findAudiencesAction);
const PICKER = { button: /^Group or team/, search: 'Search groups and teams', find: action };

function serve(groups: Audience[], units: Audience[]): void {
  const read = (all: Audience[], place: AudiencePlaces['groups']) =>
    place === 'skip' ? { items: [], next: null } : pageOf(all, place.after);
  action.mockImplementation(async (_text, from) => {
    const places = from as AudiencePlaces;
    return { kind: 'found', groups: read(groups, places.groups), units: read(units, places.units) };
  });
}

/** The names on every page, turning pages until there is no next one. */
async function everyPage(): Promise<string[][]> {
  const { loadPage } = renderHook(() => useAudiencePages()).result.current;
  const { signal } = new AbortController();
  const pages: string[][] = [];
  for (let more = true; more;) {
    const page = await loadPage({ query: 'a', page: pages.length + 1, pageSize: 20, signal });
    pages.push(page.options.map(({ label }) => label));
    more = page.hasMore;
  }
  return pages;
}

beforeEach(() => {
  action.mockReset();
});
afterEach(cleanup);

describe('picking a group or team', () => {
  it.each([
    ['a group', group, team],
    ['a team', team, group],
  ])(
    'reaches %s whose exact name sorts after more than 20 other matches of both kinds',
    async (_kind, wanted, other) => {
      const names = namesBefore(targetName, 50);
      const target = wanted(targetName);
      const same = [...names.filter((_, n) => n % 2 === 0).map(wanted), target];
      const others = names.filter((_, n) => n % 2 === 1).map(other);
      serve(
        ...((target.kind === 'group' ? [same, others] : [others, same]) as [
          Audience[],
          Audience[],
        ]),
      );
      const onPick = vi.fn();
      renderInTheme(<AudiencePicker picked={null} disabled={false} onPick={onPick} />);
      await pickFromLaterPage(PICKER, targetName, 2);
      expect(onPick).toHaveBeenCalledWith(target);
    },
  );
});

it('skips a page of divisions only for the notification picker', async () => {
  const divisions = namesBefore(targetName, 20).map(division);
  serve([], [...divisions, team(targetName)]);
  const first = { ...request(), page: 1 };
  const units = renderHook(() => useAudiencePages({ groups: false })).result.current;
  const teams = renderHook(() => useAudiencePages({ teamsOnly: true })).result.current;
  expect((await units.loadPage(first)).options).toHaveLength(20);
  const result = await teams.loadPage(first);
  expect(result.options.map(({ label }) => label)).toEqual([targetName]);
  expect(result.hasMore).toBe(false);
});

it.each([false, true])('offers Next only if a team follows the divisions (%s)', async (later) => {
  const first = namesBefore(targetName, 20).map(team);
  const divisions = namesBefore('West', 40).map(division);
  serve([], [...first, ...divisions, ...(later ? [team(targetName)] : [])]);
  const { loadPage } = renderHook(() => useAudiencePages({ teamsOnly: true })).result.current;
  const asked = request();
  const page = await loadPage({ ...asked, page: 1 });
  expect(page.options).toHaveLength(first.length);
  expect(page.hasMore).toBe(later);
  if (later) {
    const next = await loadPage({ ...asked, page: 2 });
    expect(next.options.map(({ label }) => label)).toEqual([targetName]);
    expect(next.hasMore).toBe(false);
  }
});

it('tells synced teams with the same name and place apart', async () => {
  const pair = [team('Sales'), team('Sales')].map((one, i) => ({
    ...one,
    id: `${i + 1}`.repeat(8) + '-0000-4000-8000-000000000000',
  }));
  serve([], [...pair, team('West')]);
  const teams = renderHook(() => useAudiencePages({ teamsOnly: true })).result.current;
  const { options } = await teams.loadPage({ ...request(), page: 1 });
  expect(options.map(({ label }) => label)).toEqual([
    'Sales (11111111)',
    'Sales (22222222)',
    'West',
  ]);
  expect(teams.found(pair[0]!.id)?.name).toBe('Sales (11111111)');
});

it('tells them apart also when the second is on the next page', async () => {
  const pair = [team('Sales'), team('Sales')];
  serve([], [...namesBefore('Sales', 19).map(team), ...pair]);
  const { loadPage } = renderHook(() => useAudiencePages({ teamsOnly: true })).result.current;
  const labels = async (page: number) =>
    (await loadPage({ ...request(), page })).options.map(({ label }) => label);
  expect((await labels(1)).at(-1)).toBe(`Sales (${pair[0]!.id.slice(0, 8)})`);
  expect(await labels(2)).toEqual([`Sales (${pair[1]!.id.slice(0, 8)})`]);
});

describe('groups and teams page by page', () => {
  const names = namesBefore(targetName, 100);

  it.each([
    ['taking turns', (n: number) => n % 2 === 0],
    ['all the groups first', (n: number) => n < 50],
    ['all the teams first', (n: number) => n >= 50],
    ['only a few groups', (n: number) => n % 33 === 0],
    ['no groups', () => false],
    ['no teams', () => true],
  ])('shows each once, in order, 20 to a page: %s', async (_how, isGroup) => {
    serve(
      names.filter((_, n) => isGroup(n)).map(group),
      names.filter((_, n) => !isGroup(n)).map(team),
    );
    const pages = await everyPage();
    expect(pages.flat()).toEqual(names);
    expect(pages.map((page) => page.length)).toEqual([20, 20, 20, 20, 20]);
  });

  it('leaves nothing out where the API orders names its own way', async () => {
    const groups = names.filter((_, n) => n % 3 === 0).reverse();
    const teams = names.filter((_, n) => n % 3 !== 0);
    serve(groups.map(group), teams.map(team));
    expect((await everyPage()).flat().sort()).toEqual(names);
  });

  it('reads a page again after it failed', async () => {
    serve(names.slice(0, 30).map(group), []);
    const { loadPage } = renderHook(() => useAudiencePages()).result.current;
    const asked = request();
    await loadPage({ ...asked, page: 1 });
    action.mockResolvedValueOnce({ kind: 'failed' });
    await expect(loadPage({ ...asked, page: 2 })).rejects.toThrow();
    const again = await loadPage({ ...asked, page: 2 });
    expect(again.options.map(({ label }) => label)).toEqual(names.slice(20, 30));
    expect(again.hasMore).toBe(false);
  });
});
