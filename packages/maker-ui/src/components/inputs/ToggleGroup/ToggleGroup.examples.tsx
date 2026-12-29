import { GridIcon, MenuIcon } from '../../../icons';
import { useState, type JSX } from 'react';
import type { MakerExampleSet } from '../../../examples/types';
import { ToggleGroup } from './ToggleGroup';

const ROLES = [
  { value: 'all', label: 'All' },
  { value: 'admins', label: 'Admins' },
  { value: 'authors', label: 'Authors' },
  { value: 'managers', label: 'Managers' },
];

function RoleFilter(): JSX.Element {
  const [role, setRole] = useState('all');
  return <ToggleGroup aria-label="Role" options={ROLES} value={role} onChange={setRole} />;
}

const LOOKS = [
  { value: 'cards', label: 'Cards', icon: <GridIcon /> },
  { value: 'list', label: 'List', icon: <MenuIcon /> },
];

function LookSwitch(): JSX.Element {
  const [look, setLook] = useState('cards');
  return <ToggleGroup aria-label="Show as" options={LOOKS} value={look} onChange={setLook} />;
}

export const toggleGroupExamples: MakerExampleSet = {
  group: 'Inputs',
  component: 'ToggleGroup',
  examples: [
    { title: 'List filter', render: () => <RoleFilter /> },
    { title: 'Icons', render: () => <LookSwitch /> },
    {
      title: 'Narrow: options wrap',
      render: () => (
        <div style={{ width: 220 }}>
          <RoleFilter />
        </div>
      ),
    },
  ],
};
