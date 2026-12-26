'use client';

import type { JSX } from 'react';
import { Sizes } from './node-styles';
import { WRITE_COPY as C } from './write-copy';

interface SizeChoiceProps<Name> {
  label: string;
  names: readonly Name[];
  chosen: Name;
  onChoose: (name: Name) => void;
}

/** A few sizes side by side, with the one it has marked. */
export const SizeChoice = <Name extends 'small' | 'medium' | 'full' | 'tall'>({
  label,
  names,
  chosen,
  onChoose,
}: SizeChoiceProps<Name>): JSX.Element => (
  <Sizes role="group" aria-label={label}>
    {names.map((name) => (
      <button
        key={name}
        type="button"
        aria-pressed={name === chosen}
        onClick={() => onChoose(name)}
      >
        {C[name]}
      </button>
    ))}
  </Sizes>
);
