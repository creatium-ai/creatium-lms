import type { OwnValue, Role } from '@open-lms/contracts';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { personWith } from '../../../../../../test/me';
import { aField, HOURS, LISBON, NUMBER, OFFICE } from '../../../../../../test/own-fields';
import { aPerson, held } from '../../../../../../test/people';
import { renderInTheme } from '../../../../../../test/render';
import type { OwnFieldsView } from '../load-own-fields';
import { PersonScreen } from '../PersonScreen';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('../../_actions/actions', () => ({ changePersonAction: vi.fn() }));

interface Shown {
  view?: OwnFieldsView | null;
  values?: OwnValue[];
  viewer?: Role;
  roles?: Role[];
}

const fields = (...items: (typeof NUMBER)[]): OwnFieldsView => ({ kind: 'fields', fields: items });
const show = ({ view, values = [], viewer = 'admin', roles = [] }: Shown) =>
  renderInTheme(
    <PersonScreen
      view={{
        kind: 'person',
        person: aPerson({ ownFields: values, roles: roles.map((role) => held(role)) }),
      }}
      viewer={personWith(viewer)}
      added={false}
      ownFields={view}
    />,
  );
const section = () => screen.queryByRole('region', { name: 'Details' });
const card = () => within(screen.getByRole('region', { name: 'Details' }));

const VALUES = [
  { id: NUMBER.id, value: 'E-10482' },
  { id: OFFICE.id, value: LISBON },
];

afterEach(cleanup);

describe('the company\u2019s own fields on a person\u2019s page', () => {
  it('are each a name with its value', () => {
    show({ view: fields(OFFICE, NUMBER), values: VALUES });
    const said = (role: string) =>
      card()
        .getAllByRole(role)
        .map((one) => one.textContent);
    expect(said('term')).toEqual(['Office', 'Employee number']);
    expect(said('definition')).toEqual(['Lisbon', 'E-10482']);
    expect(card().queryByText(/Empty/)).toBeNull();
  });

  it('are named when they are empty, for whoever can fill them in', () => {
    show({ view: fields(OFFICE, NUMBER, HOURS), values: VALUES });
    expect(card().getByText('Empty: Weekly hours')).toBeTruthy();
  });

  it('are counted beyond the first three that are empty', () => {
    show({ view: fields(...[1, 2, 3, 4, 5].map((n) => aField(n + 30, { name: `F${n}` }))) });
    expect(card().getByText('Empty: F1, F2, F3 and 2 more')).toBeTruthy();
    expect(card().queryByRole('definition')).toBeNull();
  });

  it('say nothing of empty ones to someone who cannot change the person', () => {
    show({ view: fields(OFFICE, HOURS), values: VALUES, viewer: 'manager' });
    expect(card().getByRole('definition').textContent).toBe('Lisbon');
    expect(card().queryByText(/Empty/)).toBeNull();
  });

  it('are not there at all for them when nothing is filled in', () => {
    show({ view: fields(OFFICE), viewer: 'manager' });
    expect(section()).toBeNull();
  });

  it('are said not to have loaded, beside the rest of the page', () => {
    show({ view: { kind: 'problem' } });
    expect(card().getByRole('status').textContent).toBe(
      'The details could not be loaded. Reload to try again.',
    );
    expect(screen.getByRole('region', { name: 'Status' })).toBeTruthy();
  });

  it('leave the page as it is for a company without any', () => {
    show({ view: null });
    expect(section()).toBeNull();
  });
});
