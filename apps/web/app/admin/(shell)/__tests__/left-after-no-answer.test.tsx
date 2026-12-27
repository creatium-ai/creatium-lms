import type { OrgUnit, Person } from '@open-lms/contracts';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aPerson } from '../../../../test/people';
import { useAssign, type Choice } from '../courses/_assigned/useAssign';
import { useUnassign } from '../courses/_assigned/useUnassign';
import { usePublish } from '../courses/_course/usePublish';
import { useItemChanges } from '../courses/_library/change/useItemChanges';
import type { LibraryCard, LibraryView } from '../courses/_library/load';
import { useMemberChange } from '../organisation/_unit/useMemberChange';
import { useUnitChange } from '../organisation/_unit/useUnitChange';
import { usePersonChanges } from '../people/_person/usePersonChanges';
import { useGroupChanges } from '../people/groups/_group/useGroupChanges';
import { useUnitChange as useUnitRoleChange } from '../roles/_units/useUnitChange';
import { useChange as useConnectorChange } from '../settings/connectors/_screen/useChange';
import { usePreferences } from '../settings/mcp/preferences';
import { useChanges as useSignInChanges } from '../settings/sign-in/_screen/useChanges';

/** What every server action below comes back with. */
const answer = vi.hoisted(() => vi.fn<() => Promise<unknown>>());
const router = { refresh: vi.fn(), push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const COUNTS = vi.hoisted(() => ({ people: 3, alreadyEnrolled: 0, wouldEnrol: 3 }));
vi.mock('../courses/_actions/actions', () => ({
  assignCourseAction: answer,
  countAssignmentAction: () => Promise.resolve({ kind: 'counted', ...COUNTS }),
  publishCourseAction: answer,
  unassignCourseAction: answer,
}));
vi.mock('../courses/_library/change/actions', () => ({ archiveItemAction: answer }));
vi.mock('../organisation/_actions/actions', () => ({
  changeMemberAction: answer,
  changeUnitAction: answer,
}));
vi.mock('../organisation/_tree/TreeProvider', () => ({
  useOrgTree: () => ({ dispatch: vi.fn(), announce: vi.fn(), focusTree: vi.fn() }),
}));
vi.mock('../people/_actions/actions', () => ({ changePersonAction: answer }));
vi.mock('../roles/_actions/actions', () => ({ changeUnitRoleAction: answer }));
vi.mock('../settings/mcp/actions', () => ({ saveMcp: answer }));

interface Screen {
  name: string;
  open: () => Promise<{ press: () => Promise<unknown>; leave: () => void }>;
  /** What the action says when the LMS gave it no answer. */
  unsure: { kind: string; reason?: string };
  /** What it says when nothing was changed. */
  refused: { kind: string; reason?: string };
}
interface More<T> extends Partial<Omit<Screen, 'open'>> {
  /** Opens the question that the change is confirmed in. */
  ask?: (now: T) => void;
}

const UNREACHABLE = { kind: 'unreachable' };
const REFUSED = { kind: 'refused' };
const because = (reason: string) => ({ kind: 'refused', reason, requestId: null });

/** One screen by its hook, and what is pressed there. */
const screenOf = <T,>(
  name: string,
  use: () => T,
  press: (now: T) => Promise<unknown>,
  { unsure = UNREACHABLE, refused = REFUSED, ask }: More<T> = {},
): Screen => ({
  name,
  unsure,
  refused,
  open: async () => {
    const { result, unmount } = renderHook(use);
    // What is asked may itself need an answer first, as the count before assigning does.
    await act(async () => ask?.(result.current));
    return { press: () => press(result.current), leave: unmount };
  },
});

const PERSON: Person = aPerson();
const ROW = { id: 'r1', name: 'Sales', caption: 'Group', due: { kind: 'none' } } as const;
const GROUP = { kind: 'group', id: 'g1', name: 'Sales', memberCount: 3 } as const;
const CHOICE: Choice = { courseId: 'c1', audience: GROUP, includeBelow: true, picked: 'Sales' };
const ITEM = { id: 'i1', title: 'Our pricing page' } as LibraryCard;
const REASONS = { unsure: because('unreachable'), refused: because('not_allowed') };
const MCP = {
  ...{ serverEnabled: true, url: null, version: 1 },
  ...{ enabled: true, chatgpt: true, claude: true },
};

const SCREENS: Screen[] = [
  screenOf(
    'publishing a course',
    () => usePublish('c1'),
    (now) => now.change(false),
    { refused: { kind: 'forbidden' } },
  ),
  screenOf(
    'archiving something in the library',
    () => useItemChanges({} as LibraryView, vi.fn()),
    (now) => now.archive(ITEM),
    { refused: { kind: 'forbidden' } },
  ),
  screenOf(
    'giving a course to a group',
    () => useAssign(vi.fn()),
    (now) => now.save(),
    { refused: { kind: 'forbidden' }, ask: (now) => now.choose(CHOICE) },
  ),
  screenOf(
    'taking a course from a group',
    () => useUnassign('c1', [ROW]),
    (now) => now.remove(),
    { refused: { kind: 'forbidden' }, ask: (now) => now.ask(ROW) },
  ),
  screenOf(
    'turning a connector off',
    () => useConnectorChange(vi.fn()),
    (now) => now.run(answer as Parameters<ReturnType<typeof useConnectorChange>['run']>[0]),
  ),
  screenOf(
    'the settings of sign-in',
    () => useSignInChanges(),
    (now) => now.run(answer as () => Promise<{ kind: string }>),
    { ...REASONS, refused: because('name_taken') },
  ),
  screenOf(
    'a manager of a team',
    () => useUnitRoleChange('u1'),
    (now) => now.run('p1', 'Grace Mbeki', 'give'),
    { refused: { kind: 'above_you' } },
  ),
  screenOf(
    'the people of a team',
    () => useMemberChange('u1', vi.fn()),
    (now) => now.run({ id: 'p1', name: 'Grace Mbeki' }, 'add'),
    { refused: { kind: 'not_placed' } },
  ),
  screenOf(
    'the name of a team',
    () => useUnitChange((_unit: OrgUnit | null) => undefined, vi.fn()),
    (now) => now.run({ kind: 'rename', id: 'u1', name: 'Sales' }),
    { refused: { kind: 'failed' } },
  ),
  screenOf(
    'a person',
    () => usePersonChanges(PERSON),
    (now) => now.run({ kind: 'deactivate' }),
    { refused: { kind: 'failed' } },
  ),
  screenOf(
    'a group',
    () => useGroupChanges(),
    (now) => now.run('details', answer as () => Promise<{ kind: string }>),
    REASONS,
  ),
  screenOf(
    'which assistants may connect',
    () => usePreferences(MCP),
    (now) => now.confirm(),
    { unsure: { kind: 'failed' }, ask: (now) => now.setAsked('chatgpt') },
  ),
];

beforeEach(() => vi.resetAllMocks());
afterEach(cleanup);

const lost = (): Promise<never> => Promise.reject(new Error('connection lost'));

describe.each(SCREENS)('after no answer to a change, Back does not show $name as it was', (one) => {
  it.each([
    ['the answer was lost', lost],
    ['the LMS gave none', () => Promise.resolve(one.unsure)],
  ])('when %s: the pages go when the person leaves', async (_how, comes) => {
    answer.mockImplementation(comes);
    const { press, leave } = await one.open();
    await act(press);
    // Drawn anew now, a page would lose the message about it while the LMS is down.
    expect(router.refresh).not.toHaveBeenCalled();
    leave();
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('when the person left before that was known: they go as soon as it is', async () => {
    let lose = (): void => undefined;
    answer.mockReturnValue(new Promise((_, reject) => (lose = () => reject(new Error('lost')))));
    const { press, leave } = await one.open();
    let pressed: Promise<unknown> = Promise.resolve();
    act(() => void (pressed = press()));
    leave();
    expect(router.refresh).not.toHaveBeenCalled();
    lose();
    await pressed;
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('but they stay when nothing was changed', async () => {
    answer.mockResolvedValue(one.refused);
    const { press, leave } = await one.open();
    await act(press);
    leave();
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
