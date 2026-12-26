'use client';

import { useEffect, useState, type JSX, type ReactNode } from 'react';
import { equationOf } from './equation';

/** An equation. Until it is drawn, and where it cannot be, it is what its author typed. */
export function PageMath({ tex }: { tex: string }): JSX.Element {
  const [drawn, setDrawn] = useState<{ tex: string; math: ReactNode } | null>(null);
  useEffect(() => {
    let isHere = true;
    void equationOf(tex)
      .then((math) => (isHere ? setDrawn({ tex, math }) : undefined))
      .catch(() => undefined);
    return () => {
      isHere = false;
    };
  }, [tex]);
  return <span data-math>{(drawn?.tex === tex ? drawn.math : null) ?? <code>{tex}</code>}</span>;
}
