'use client';

import type { LearnerThemeId } from '@open-lms/contracts';
import { useEffect } from 'react';
import { KEPT_THEME_COOKIE } from './kept-theme-cookie';

const YEAR_S = 60 * 60 * 24 * 365;

/**
 * Remembers the theme on the screen, for when the brand cannot be read on a refresh. Another theme
 * would replace the whole frame, and a playing video with it.
 */
export function KeepTheme({ id }: { id: LearnerThemeId }): null {
  useEffect(() => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${KEPT_THEME_COOKIE}=${id}; Path=/; Max-Age=${YEAR_S}; SameSite=Lax${secure}`;
  }, [id]);
  return null;
}
