'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import { initialOf, type LmsRow } from './row';

/** The logo, or the first letter of the name where there is none or it does not load. */
export function LmsLogo({ name, logo }: Pick<LmsRow, 'name' | 'logo'>): JSX.Element {
  const picture = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState<string>();
  // It can fail before the page listens for it.
  useEffect(() => {
    const { complete, naturalWidth } = picture.current ?? {};
    if (logo !== null && complete && naturalWidth === 0) {
      setFailed(logo);
    }
  }, [logo]);
  return logo === null || failed === logo ? (
    <>{initialOf(name)}</>
  ) : (
    <img ref={picture} src={logo} alt="" onError={() => setFailed(logo)} />
  );
}
