'use client';

import { useEffect, useRef, useState, type JSX } from 'react';
import { useIsOnLight } from '../../../_brand/logo-ground';

/** From here on a logo gets more height, or its words are too small to read. */
const WIDE = 2;

const isWide = ({ naturalWidth, naturalHeight }: HTMLImageElement): boolean =>
  naturalHeight > 0 && naturalWidth / naturalHeight >= WIDE;

/** A company's logo. Its shape and its ground are read in the browser; the theme's styles use them. */
export function LogoPicture({ src, name }: { src: string; name: string }): JSX.Element {
  const picture = useRef<HTMLImageElement>(null);
  const [wide, setWide] = useState(false);
  // Unread, it stays as it is: a white logo on a light tile would be gone.
  const onLight = useIsOnLight(src, false);
  // It can load before the page listens for it.
  useEffect(() => {
    if (picture.current?.complete) {
      setWide(isWide(picture.current));
    }
  }, [src]);
  return (
    <img
      ref={picture}
      src={src}
      alt={name}
      data-wide={wide || undefined}
      data-on-light={onLight || undefined}
      onLoad={(event) => setWide(isWide(event.currentTarget))}
    />
  );
}
