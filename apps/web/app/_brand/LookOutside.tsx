'use client';

import GlobalStyles from '@mui/material/GlobalStyles';
import type { BrandLook } from '@open-lms/contracts';
import type { JSX } from 'react';
import { hasCompanyLook } from './palette';
import { learnerStyle } from './learner-colors';

/** The company's colors for what is drawn outside the frame of a learner theme, such as a window. */
export function LookOutside({ look }: { look: BrandLook | null }): JSX.Element | null {
  return hasCompanyLook(look) ? <GlobalStyles styles={{ body: learnerStyle(look) }} /> : null;
}
