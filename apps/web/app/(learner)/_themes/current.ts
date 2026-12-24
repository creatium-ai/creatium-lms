import 'server-only';
import { cookies } from 'next/headers';
import { loadBrand } from '../../_api/brand';
import { installTheme, themeFrom, THEMES } from './index';
import { KEPT_THEME_COOKIE } from './kept-theme-cookie';
import type { LearnerTheme } from './types';

/** The theme this browser drew last, or the install's on a first visit. */
async function keptTheme(): Promise<LearnerTheme> {
  const kept = (await cookies()).get(KEPT_THEME_COOKIE)?.value;
  return THEMES.find(({ id }) => id === kept) ?? installTheme();
}

/**
 * The one theme this organization's learners see. The brand is read once for a whole page. When it
 * cannot be read, the page keeps the theme it has.
 */
export async function currentTheme(): Promise<LearnerTheme> {
  const { theme, isUnread } = await loadBrand();
  if (isUnread) {
    return keptTheme();
  }
  return theme === null ? installTheme() : themeFrom(theme);
}
