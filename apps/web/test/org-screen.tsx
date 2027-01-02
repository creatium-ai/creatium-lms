import type { OrgUnit, OrgUnitMember, UnitRoleHolder } from '@open-lms/contracts';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, type JSX, type ReactNode } from 'react';
import { navigation } from './next-navigation';
import { fakeTreeApi, type FakeTreeApi } from './org-tree-api';
import { renderInTheme } from './render';
import { OrgScreen } from '../app/admin/(shell)/organisation/_tree/OrgScreen';
import type { UnitPage } from '../app/admin/(shell)/organisation/_data/unit-page';
import type { UnitView } from '../app/admin/(shell)/organisation/_unit/load';
import { UnitCard } from '../app/admin/(shell)/organisation/_unit/UnitCard';

export interface Shown {
  user: ReturnType<typeof userEvent.setup>;
  api: FakeTreeApi;
}
interface ShowOptions {
  canManage?: boolean;
  /** Whether the viewer may place people in units and remove them. */
  managesPeople?: boolean;
  /** Whether the viewer may give people courses. */
  givesCourses?: boolean;
  unit?: OrgUnit;
  members?: OrgUnitMember[];
  /** Who manages the chosen unit, for a viewer who may see that; left out, they may not. */
  managers?: UnitRoleHolder[];
  progress?: UnitPage['progress'];
}

function viewOf(api: FakeTreeApi, managers?: UnitRoleHolder[]): UnitView {
  const id = new URLSearchParams(navigation.search).get('unit');
  const unit = api.units.find((candidate) => candidate.id === id);
  if (id === null) {
    return { kind: 'none' };
  }
  const inside = api.units.filter(({ parentId }) => parentId === id);
  return unit
    ? {
        kind: 'unit',
        unit,
        members: {
          ok: true,
          data: {
            items: api.members.slice(0, 25),
            nextCursor: api.members.length > 25 ? '25' : null,
          },
        },
        inside: {
          ok: true,
          data: { items: inside.slice(0, 25), nextCursor: inside.length > 25 ? '25' : null },
        },
        managers: managers ? { ok: true, data: { items: managers, nextCursor: null } } : null,
      }
    : { kind: 'problem', problem: 'not_found', requestId: null };
}

/** Its cleanup runs before that of what is in it, so also before a refresh asked for on leaving. */
function Page({ onLeave, children }: { onLeave: () => void; children: ReactNode }): JSX.Element {
  useEffect(() => onLeave, []);
  return <>{children}</>;
}

/** The whole section over a fake tree: choosing a unit changes the address and the page, as Next.js does. */
export function show(units: OrgUnit[], options: ShowOptions = {}): Shown {
  const { managesPeople = false, givesCourses } = options;
  const { canManage = true, unit, members, managers, progress } = options;
  const api = fakeTreeApi(units, members, progress);
  navigation.search = unit ? `unit=${unit.id}` : '';
  const top = units.filter(({ parentId }) => !units.some(({ id }) => id === parentId));
  const first = {
    ok: true as const,
    data: { items: top.slice(0, 25), nextCursor: top.length > 25 ? '25' : null, progress },
  };
  let isShown = true;
  const ui = () => (
    <Page onLeave={() => void (isShown = false)}>
      <OrgScreen title="Teams" first={first} canManage={canManage}>
        <UnitCard view={viewOf(api, managers)} seesPeople {...{ managesPeople, givesCourses }} />
      </OrgScreen>
    </Page>
  );
  const { rerender } = renderInTheme(ui());
  navigation.push.mockImplementation((href: string) => {
    navigation.search = href.split('?')[1] ?? '';
    rerender(ui());
  });
  navigation.refresh.mockImplementation(() => (isShown ? rerender(ui()) : undefined));
  return { user: userEvent.setup(), api };
}

/** Found also while the page of the chosen unit has taken its place. */
export const tree = () => screen.getByRole('tree', { name: 'All teams', hidden: true });
export const rows = () => within(tree()).getAllByRole('treeitem', { hidden: true });
/** The names the rows show: after the arrow, and the picture of a unit that is closed. */
export const names = () =>
  rows().map((row) => [...row.children].filter((part) => part.tagName !== 'IMG')[1]?.textContent);
export const row = (name: string) =>
  within(tree()).getByRole('treeitem', { name: new RegExp(`^${name}`), hidden: true });
