'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import type { BrandLook } from '@open-lms/contracts';
import { hexToRgb } from '@open-lms/maker-ui/colors';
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

/** What the light does to a photograph, for a filter in sRGB. Admin > Brand shows it as well. */
export function CoverLightSteps({ mainColor }: Pick<BrandLook, 'mainColor'>): JSX.Element {
  const [r, g, b] = hexToRgb(mainColor).map((channel) => channel / 255);
  const matrix = `0 0 0 0 ${r}  0 0 0 0 ${g}  0 0 0 0 ${b}  -5 3 2 0 0.02`;
  return (
    <>
      <feComponentTransfer result="cool">
        <feFuncR type="gamma" amplitude="0.92" exponent="1.04" offset="0.018" />
        <feFuncG type="gamma" amplitude="0.97" exponent="0.92" offset="0.018" />
        <feFuncB type="gamma" amplitude="1.04" exponent="0.82" offset="0.048" />
      </feComponentTransfer>
      <feColorMatrix in="cool" type="saturate" values="0.78" result="lit" />
      <feColorMatrix in="SourceGraphic" type="matrix" values={matrix} result="tint" />
      <feBlend mode="screen" in="tint" in2="lit" result="colored" />
      <feComposite in="colored" in2="SourceAlpha" operator="in" />
    </>
  );
}

/** Cool the shared photographs and tint the teal areas with the company's main color.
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
            <CoverLightSteps mainColor={look.mainColor} />
          </filter>
        </defs>
      </svg>
    </>
  );
}
