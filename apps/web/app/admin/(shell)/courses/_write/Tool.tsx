'use client';

import type { JSX } from 'react';
import { ToolIcon, type ToolName } from './ToolIcon';
import { WRITE_COPY as C } from './write-copy';
import * as S from './tool-styles';

interface ToolProps {
  name: ToolName;
  onClick: () => void;
  /** Whether it is on for the words that are chosen. Left out for one that only does something. */
  isOn?: boolean;
  /** For one that opens a menu: whether it is open. */
  isOpen?: boolean;
  disabled?: boolean;
}

export const Tool = ({ name, onClick, isOn, isOpen, disabled }: ToolProps): JSX.Element => (
  <S.Tool
    type="button"
    aria-label={C[name]}
    title={C[name]}
    aria-pressed={isOn}
    aria-haspopup={isOpen === undefined ? undefined : 'listbox'}
    aria-expanded={isOpen}
    disabled={disabled}
    // The words stay chosen while a tool is pressed.
    onMouseDown={(event) => event.preventDefault()}
    onClick={onClick}
  >
    <ToolIcon name={name} />
  </S.Tool>
);
