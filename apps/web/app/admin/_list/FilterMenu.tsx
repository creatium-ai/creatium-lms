'use client';

import { Button, ChevronDownIcon, Menu, type MenuEntry } from '@open-lms/maker-ui';
import type { JSX } from 'react';
import * as S from './styles';

export interface FilterMenuProps {
  /** What was chosen, on the button. */
  words: string;
  items: MenuEntry[];
}

/** Whom a list shows, in one menu. Its button says what was chosen. */
export const FilterMenu = ({ words, items }: FilterMenuProps): JSX.Element => (
  <Menu
    label="Show"
    items={items}
    renderTrigger={(trigger) => (
      <S.FilterButton>
        <Button
          {...trigger}
          variant="secondary"
          size="lg"
          aria-label={`Show: ${words}`}
          endIcon={<ChevronDownIcon size={16} />}
        >
          <span>{words}</span>
        </Button>
      </S.FilterButton>
    )}
  />
);
