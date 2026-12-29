'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import type { BrandLook } from '@open-lms/contracts';
import { useId, type JSX } from 'react';
import { DEFAULT_PICTURES } from '../admin/(shell)/courses/_cover/defaults';
import { hasCompanyLook } from './palette';

// MediaCard accepts a URL, so it cannot forward data attributes to its image.
// Match only the local assets bundled with the app, never an upload or an external URL.
const sharedPictures = [
  ...DEFAULT_PICTURES.map(({ src }) => `img[src=${JSON.stringify(src)}]`),
  'img[data-shared-cover]',
  'main[data-shared-entry]::before',
  '[data-home-banner]:not([data-own])::before',
].join(', ');

/** Gray that is as light as the photograph, a little cool. */
const CHARCOAL =
  '0.235 0.79 0.08 0 0.029  0.242 0.814 0.082 0 0.03  0.252 0.847 0.086 0 0.031  0 0 0 1 0';
/** Seen only where the photograph is teal, the more the stronger the teal is. */
const WHERE_TEAL = '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -6 3.6 2.4 0 0';

/** What the light does to a photograph, for a filter in sRGB. Admin > Brand shows it as well. */
export function CoverLightSteps(): JSX.Element {
  return (
    <>
      <feComponentTransfer result="cool">
        <feFuncR type="gamma" amplitude="0.92" exponent="1.04" offset="0.018" />
        <feFuncG type="gamma" amplitude="0.97" exponent="0.92" offset="0.018" />
        <feFuncB type="gamma" amplitude="1.04" exponent="0.82" offset="0.048" />
      </feComponentTransfer>
      <feColorMatrix in="cool" type="saturate" values="0.78" result="lit" />
      <feColorMatrix in="SourceGraphic" type="matrix" values={CHARCOAL} result="charcoal" />
      <feColorMatrix in="SourceGraphic" type="matrix" values={WHERE_TEAL} result="teal" />
      <feComposite in="charcoal" in2="teal" operator="in" result="clothes" />
      <feComposite in="clothes" in2="lit" operator="over" result="calm" />
      <feComposite in="calm" in2="SourceAlpha" operator="in" />
    </>
  );
}

/** Cool the shared photographs and turn their teal clothes charcoal, which suits every brand. In a
 * company's main color they looked painted: a red one made them pink.
 * The original files, personal uploads and remote thumbnails stay untouched. */
export function CoverLight({ look }: { look: BrandLook | null }): JSX.Element | null {
  const id = useId();
  if (!hasCompanyLook(look)) {
    return null;
  }
  return (
    <>
      <GlobalStyles
        styles={{
          [sharedPictures]: { filter: `url("#${id}")` },
        }}
      />
      <svg
        width="0"
        height="0"
        aria-hidden="true"
        focusable="false"
        style={{ position: 'absolute', pointerEvents: 'none' }}
      >
        <defs>
          <filter id={id} colorInterpolationFilters="sRGB">
            <CoverLightSteps />
          </filter>
        </defs>
      </svg>
    </>
  );
}
