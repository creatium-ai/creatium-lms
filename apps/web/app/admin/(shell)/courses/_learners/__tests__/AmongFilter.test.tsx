import type { LearnerStatus } from '@open-lms/contracts';
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aLearner } from '../../../../../../test/courses';
import { namesBefore, pageOf } from '../../../../../../test/pages';
import { pickFromLaterPage } from '../../../../../../test/picker';
import { anId } from '../../../../../../test/org-units';
import { renderInTheme } from '../../../../../../test/render';
import { findAudiencesAction } from '../../_actions/actions';
import { readCourseGroupsAction } from '../../_groups/actions';
import type { Audience, AudiencePlaces } from '../../_actions/assign';
import type { ChosenAmong } from '../learner-filter';
import { LearnersSection } from '../LearnersSection';
import { toRow } from '../model';

const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/admin/analytics/c1',
}));
vi.mock('../../_actions/actions', () => ({ findAudiencesAction: vi.fn() }));
vi.mock('../../_groups/actions', () => ({ readCourseGroupsAction: vi.fn() }));

const action = vi.mocked(findAudiencesAction);
const BASE = '/admin/analytics/c1?course=Fire+safety';
const NIGHT: ChosenAmong = {
  kind: 'team',
  id: anId(),
  name: 'Night shift',
  place: 'a team in Sales / North',
  below: false,
};
const team = (name: string, id = anId()): Audience => ({
  kind: 'unit',
  id,
  name,
  unitKind: 'team',
  path: 'Sales / North',
});
const group = (name: string): Audience => ({ kind: 'group', id: anId(), name, memberCount: 3 });

function serve(groups: Audience[], units: Audience[]): void {
  const read = (all: Audience[], place: AudiencePlaces['groups']) =>
    place === 'skip' ? { items: [], next: null } : pageOf(all, place.after);
  action.mockImplementation(async (_text, from) => {
    const places = from as AudiencePlaces;
    return { kind: 'found', groups: read(groups, places.groups), units: read(units, places.units) };
  });
}

interface Shown {
  among?: ChosenAmong | null;
  status?: LearnerStatus;
  nobody?: boolean;
  /** False for a manager of some teams, who may see no groups. */
  groups?: boolean;
}
const section = ({ among = null, status = 'all', nobody = false, groups = true }: Shown = {}) => (
  <LearnersSection
    course={{ id: 'c1', title: 'Fire safety' }}
    view={{
      kind: 'learners',
      status,
      among,
      rows: nobody ? [] : [toRow(aLearner())],
      after: null,
      next: null,
    }}
    base={BASE}
    abilities={{ enrol: false, remove: false, readGroups: groups } as never}
    everyone={groups}
  />
);
const show = (shown?: Shown) => renderInTheme(section(shown));
const picker = (name: RegExp | string = /^Team or group: /) => screen.getByRole('button', { name });
const push = (to: string) => expect(router.push).toHaveBeenCalledWith(to, { scroll: false });
const options = async () =>
  (await screen.findAllByRole('option')).map((option) => option.textContent);

const own = vi.mocked(readCourseGroupsAction);

beforeEach(() => {
  vi.clearAllMocks();
  own.mockResolvedValue({ kind: 'ok', data: { groups: [], sets: [] } });
});
afterEach(cleanup);

describe('the groups of the course itself', () => {
  const morning = { id: anId(), name: 'Morning class', people: 2 };
  const day = { id: anId(), name: 'Day classes', people: 2, groupIds: [morning.id] };
  const lists = { kind: 'ok' as const, data: { groups: [morning], sets: [day] } };

  it('stand first, and filter the list as teams do', async () => {
    serve([], [team('North')]);
    own.mockResolvedValue(lists);
    show({ groups: false });
    await userEvent.click(picker(/^Team: /));
    expect(await options()).toEqual([
      'Everyone',
      'Morning classA group in this course',
      'Day classesA set of groups in this course',
      'NorthTeam in Sales / North',
    ]);
    expect(own).toHaveBeenCalledWith('c1');
    await userEvent.click(screen.getByRole('option', { name: /^Day/ }));
    push(`${BASE}&groupset=${day.id}`);
    await userEvent.click(picker(/^Team: /));
    await userEvent.click(await screen.findByRole('option', { name: /^Morning/ }));
    push(`${BASE}&coursegroup=${morning.id}`);
  });

  it('are left out by a server that has none, and a failure is said', async () => {
    serve([], [team('North')]);
    own.mockResolvedValue({ kind: 'refused', why: 'gone' });
    const shown = show();
    await userEvent.click(picker());
    expect(await options()).toEqual(['Everyone', 'NorthTeam in Sales / North']);
    shown.unmount();
    own.mockResolvedValue({ kind: 'refused', why: 'failed' });
    show();
    await userEvent.click(picker());
    expect(await screen.findByText(/could not be searched just now/)).toBeTruthy();
  });
});

describe('choosing one team or group', () => {
  it('goes to the first page of its people, and keeps the status and the rest', async () => {
    const wanted = team('North');
    const late = group('March class');
    serve([late], [wanted]);
    show({ status: 'late' });
    await userEvent.click(picker());
    expect(await options()).toEqual([
      'Everyone',
      'March classGroup, 3 people',
      'NorthTeam in Sales / North',
    ]);
    await userEvent.click(screen.getByRole('option', { name: /^North/ }));
    push(`${BASE}&team=${wanted.id}&status=late`);
    await userEvent.click(picker());
    await userEvent.click(await screen.findByRole('option', { name: /^March class/ }));
    push(`${BASE}&group=${late.id}&status=late`);
  });

  it('reaches a team that sorts after more than 20 others', async () => {
    const wanted = team('Sales');
    serve([], [...namesBefore('Sales', 25).map((name) => team(name)), wanted]);
    show();
    const search = { button: /^Team or group/, search: 'Search teams and groups', find: action };
    await pickFromLaterPage(search, 'Sales');
    push(`${BASE}&team=${wanted.id}`);
  });

  it('offers a manager teams alone, and asks for no groups', async () => {
    serve([group('March class')], [team('North')]);
    show({ groups: false });
    await userEvent.click(picker(/^Team: /));
    expect(screen.getByRole('combobox', { name: 'Search teams' })).toBeTruthy();
    expect(await options()).toEqual(['Everyone', 'NorthTeam in Sales / North']);
    expect(action.mock.calls.every(([, from]) => (from as AudiencePlaces).groups === 'skip')).toBe(
      true,
    );
  });

  it('says when the teams cannot be read', async () => {
    action.mockResolvedValue({ kind: 'failed' });
    show();
    await userEvent.click(picker());
    const said = 'Teams and groups could not be searched just now. Try again.';
    expect(await screen.findByText(said)).toBeTruthy();
  });
});

describe('the chosen one', () => {
  it('is named with the teams above it, stands in the list in full, and can be taken away', async () => {
    serve([], [team('Night shift', NIGHT.id), team('North')]);
    show({ among: NIGHT, status: 'late' });
    expect(screen.getByText('Only Night shift, a team in Sales / North.')).toBeTruthy();
    await userEvent.click(picker('Team or group: Night shift'));
    expect(await options()).toEqual([
      'Everyone',
      'Night shiftA team in Sales / North',
      'NorthTeam in Sales / North',
    ]);
    expect(screen.getByRole('option', { selected: true }).textContent).toMatch(/^Night shift/);
    await userEvent.click(screen.getByRole('option', { name: 'Everyone' }));
    push(`${BASE}&status=late`);
  });

  it.each([
    [
      { ...NIGHT, below: true },
      'Only Night shift, a team in Sales / North, and the teams below it.',
    ],
    [
      { ...NIGHT, kind: 'group', name: 'March class', place: 'a group' },
      'Only March class, a group.',
    ],
    [{ kind: 'team', id: NIGHT.id }, 'Only the chosen team.'],
    [{ kind: 'group', id: NIGHT.id }, 'Only the chosen group.'],
  ] as const)('is said in one sentence: %#', (among, words) => {
    show({ among });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByText('Everyone enrolled, now or before.')).toBeNull();
  });

  it('never shows an id for a name that could not be read', () => {
    show({ among: { kind: 'group', id: NIGHT.id } });
    expect(picker('Team or group: Chosen group')).toBeTruthy();
  });

  it('stays while the status changes', async () => {
    show({ among: NIGHT });
    await userEvent.click(screen.getByRole('button', { name: /^Show: / }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Overdue' }));
    push(`${BASE}&team=${NIGHT.id}&status=late`);
  });

  it('goes with the file', async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 502 }));
    vi.stubGlobal('fetch', send);
    show({ among: NIGHT, status: 'late' });
    await userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));
    await waitFor(() =>
      expect(send.mock.calls).toEqual([
        [`/admin/analytics/c1/export?status=late&team=${NIGHT.id}`],
      ]),
    );
    vi.unstubAllGlobals();
  });
});

describe('nobody in it', () => {
  it.each([
    ['all', 'Nobody in Night shift is in this course', ''],
    ['finished', 'Nobody in Night shift is done yet', '&status=finished'],
    ['late', 'Nobody in Night shift is overdue', '&status=late'],
    ['not_finished', 'Nobody in Night shift still has this to do', '&status=not_finished'],
  ] as const)('is said for %s, and only the team is taken away', async (status, words, kept) => {
    show({ among: NIGHT, status, nobody: true });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export CSV' }).disabled).toBe(
      true,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Show all learners' }));
    push(`${BASE}${kept}`);
  });

  it('is said of one whose name could not be read', () => {
    show({ among: { kind: 'team', id: NIGHT.id }, nobody: true });
    expect(screen.getByText('Nobody in the chosen team is in this course')).toBeTruthy();
  });

  it('says that a team or group is gone, with the same way back', async () => {
    show({ among: { kind: 'team', id: NIGHT.id, gone: true }, status: 'late', nobody: true });
    expect(screen.getByText('This team or group is gone, or you cannot see it')).toBeTruthy();
    expect(screen.queryByText(/^Only /)).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Show all learners' }));
    push(`${BASE}&status=late`);
  });
});

describe('what changes while the page is open', () => {
  const send = vi.fn<typeof fetch>();
  beforeEach(() => vi.stubGlobal('fetch', send));
  afterEach(() => vi.unstubAllGlobals());
  const exporting = () => userEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

  it('a new name for the chosen one is on the button and in the line, with the same people', async () => {
    const north = team('North');
    serve([], [north]);
    const { rerender } = show();
    await userEvent.click(picker());
    await userEvent.click(await screen.findByRole('option', { name: /^North/ }));
    const chosen = { ...NIGHT, id: north.id, name: 'North' };
    rerender(section({ among: chosen }));
    expect(picker('Team or group: North')).toBe(document.activeElement);
    rerender(section({ among: { ...chosen, name: 'Far north' } }));
    expect(picker('Team or group: Far north')).toBeTruthy();
    expect(screen.getByText(/^Only Far north, /)).toBeTruthy();
  });

  it('a second choice made before the first is there keeps the first', async () => {
    const north = team('North');
    serve([], [north]);
    const { rerender } = show();
    await userEvent.click(picker());
    await userEvent.click(await screen.findByRole('option', { name: /^North/ }));
    await userEvent.click(screen.getByRole('button', { name: /^Show: / }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Overdue' }));
    expect(router.push).toHaveBeenLastCalledWith(`${BASE}&team=${north.id}&status=late`, {
      scroll: false,
    });
    // The page as it is now decides again, also when it is not what was asked for.
    rerender(section());
    await userEvent.click(screen.getByRole('button', { name: /^Show: / }));
    await userEvent.click(screen.getByRole('menuitemradio', { name: 'Done' }));
    expect(router.push).toHaveBeenLastCalledWith(`${BASE}&status=finished`, { scroll: false });
  });

  it('a file is of the people on the page, not of a choice that is on its way', async () => {
    const north = team('North');
    serve([], [north]);
    send.mockResolvedValue(new Response(null, { status: 502 }));
    show({ among: NIGHT });
    await userEvent.click(picker());
    await userEvent.click(await screen.findByRole('option', { name: /^North/ }));
    await exporting();
    expect(picker('Team or group: Night shift')).toBeTruthy();
    expect(send.mock.calls).toEqual([[`/admin/analytics/c1/export?status=all&team=${NIGHT.id}`]]);
  });

  it('no file is made of one that is gone since, and the page says so', async () => {
    send.mockResolvedValue(new Response(null, { status: 404 }));
    show({ among: NIGHT });
    await exporting();
    const said =
      'There is no file: this course, team or group is gone, or you cannot see it. Reload the page.';
    expect(await screen.findByText(said)).toBeTruthy();
  });
});
