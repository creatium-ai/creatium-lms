'use client';

import type { PageColor } from '@open-lms/contracts';
import type { JSX } from 'react';
import * as S from './color-styles';
import { colorOf } from './word-marks';
import { Quiet } from './write-styles';
import { WRITE_COPY as C } from './write-copy';

const NAMED = [
  { value: 'main', label: C.mainColor },
  { value: 'accent', label: C.accentColor },
  { value: 'gray', label: C.gray },
] as const;
const START = '#10515A';

interface SwatchesProps {
  /** Whether it is for words, or for what is under them. */
  kind: 'color' | 'highlight';
  now: PageColor | null;
  choose: (color: PageColor | null) => void;
}

/** The colors of the company, any other one, and none. The words stay chosen all the while. */
export function Swatches({ kind, now, choose }: SwatchesProps): JSX.Element {
  const own = now?.startsWith('#') ? now : null;
  return (
    <>
      {NAMED.map(({ value, label }) => (
        <S.Swatch
          key={value}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={now === value}
          data-kind={kind}
          data-name={value}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(value)}
        />
      ))}
      <S.Own title={C.ownColor} data-on={own !== null || undefined}>
        <input
          type="color"
          aria-label={C.ownColor}
          value={own ?? START}
          onChange={({ target }) => choose(colorOf(target.value))}
        />
      </S.Own>
      <Quiet type="button" disabled={now === null} onClick={() => choose(null)}>
        {C.noColor}
      </Quiet>
    </>
  );
}
