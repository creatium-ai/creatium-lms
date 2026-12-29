import { GridIcon, MenuIcon, type ToggleGroupOption } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import { LIST_COPY } from '../_copy/courses';
import type { CoursesLook } from './list-state';
import * as S from './styles';

const LOOKS: readonly (ToggleGroupOption & { value: CoursesLook })[] = [
  { value: 'cards', label: LIST_COPY.cards, icon: <GridIcon /> },
  { value: 'list', label: LIST_COPY.list, icon: <MenuIcon /> },
];

export interface LookSwitchProps {
  look: CoursesLook;
  onChange: (look: CoursesLook) => void;
}

/** Cards or rows, one press away. */
export function LookSwitch({ look, onChange }: LookSwitchProps): JSX.Element {
  return (
    <S.Look
      aria-label={LIST_COPY.look}
      options={LOOKS}
      value={look}
      onChange={(value) => onChange(value === 'list' ? 'list' : 'cards')}
    />
  );
}
