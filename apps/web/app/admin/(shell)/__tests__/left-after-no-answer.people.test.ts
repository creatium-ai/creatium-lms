import type { OrgUnit } from '@open-lms/contracts';
import { vi } from 'vitest';
import { aPerson } from '../../../../test/people';
import { useMemberChange } from '../organisation/_unit/useMemberChange';
import { useUnitChange } from '../organisation/_unit/useUnitChange';
import { usePersonChanges } from '../people/_person/usePersonChanges';
import { useGroupChanges } from '../people/groups/_group/useGroupChanges';
import { useUnitChange as useUnitRoleChange } from '../roles/_units/useUnitChange';

const { answer, because, describeBackAfterNoAnswer, router, screenOf } = await vi.hoisted(
  () => import('../../../../test/left-after-no-answer'),
);
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('../organisation/_actions/actions', () => ({
  changeMemberAction: answer,
  changeUnitAction: answer,
}));
vi.mock('../organisation/_tree/TreeProvider', () => ({
  useOrgTree: () => ({ dispatch: vi.fn(), announce: vi.fn(), focusTree: vi.fn() }),
}));
vi.mock('../people/_actions/actions', () => ({ changePersonAction: answer }));
vi.mock('../roles/_actions/actions', () => ({ changeUnitRoleAction: answer }));

describeBackAfterNoAnswer([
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
    () => usePersonChanges(aPerson()),
    (now) => now.run({ kind: 'deactivate' }),
    { refused: { kind: 'failed' } },
  ),
  screenOf(
    'a group',
    () => useGroupChanges(),
    (now) => now.run('details', answer as () => Promise<{ kind: string }>),
    { unsure: because('unreachable'), refused: because('not_allowed') },
  ),
]);
