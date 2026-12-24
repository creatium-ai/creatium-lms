'use client';

import type { JSX } from 'react';
import { BrandTheme, type BrandThemeProps } from '../../_brand/BrandTheme';
import { ADMIN_LOOK } from '.';

/** The admin's own look, in the organisation's colors. */
export function AdminTheme(props: Omit<BrandThemeProps, 'base'>): JSX.Element {
  return <BrandTheme {...props} base={ADMIN_LOOK} />;
}
