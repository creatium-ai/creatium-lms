'use client';

import type { JSX } from 'react';
import { BrandTheme, type BrandThemeProps } from '../../_brand/BrandTheme';
import { ShownLookScope } from '../../_brand/ShownLook';
import { ADMIN_LOOK } from '.';

/** The admin's own look, in the organisation's colors. The Brand page can try others on it. */
export function AdminTheme({ look, children }: Omit<BrandThemeProps, 'base'>): JSX.Element {
  return (
    <ShownLookScope look={look}>
      {(shown) => (
        <BrandTheme look={shown} base={ADMIN_LOOK}>
          {children}
        </BrandTheme>
      )}
    </ShownLookScope>
  );
}
