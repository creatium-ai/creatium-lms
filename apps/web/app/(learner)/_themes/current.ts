import 'server-only';
import { loadBrand } from '../../_api/brand';
import { installTheme, themeFrom } from './index';
import type { LearnerTheme } from './types';

/** The one theme this organization's learners see. The brand is read once for a whole page. */
export async function currentTheme(): Promise<LearnerTheme> {
  const { theme } = await loadBrand();
  return theme === null ? installTheme() : themeFrom(theme);
}
