import 'server-only';
import { APP_LANGUAGES, type AppLanguage } from '@open-lms/contracts';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { loadMyLanguage } from '../_api/my-language';
import { ENGLISH, LANGUAGE_COOKIE } from './languages';

/** `LMS_LANGUAGES`, such as `en,es`. English is always there. A code nobody knows is passed over. */
export function offeredLanguages(): AppLanguage[] {
  const given = (process.env.LMS_LANGUAGES ?? '').split(',').map((code) => code.trim());
  return APP_LANGUAGES.filter((code) => code === ENGLISH || given.includes(code));
}

/** Without a second language nothing about languages is asked, kept or shown. */
export const hasLanguages = (): boolean => offeredLanguages().length > 1;

export interface PageLanguage {
  language: AppLanguage;
  /** Chosen by the person or their company, so this browser may remember it. */
  isTheirs: boolean;
}

/**
 * The language of this page: what the person chose, else their company. Signed out it is the one
 * this browser showed last, else that of the company whose address this is.
 */
export const pageLanguage = cache(async (company?: AppLanguage): Promise<PageLanguage> => {
  if (!hasLanguages()) {
    return { language: ENGLISH, isTheirs: false };
  }
  const offered = offeredLanguages();
  const known = (code: string | null | undefined) => offered.find((one) => one === code);
  const mine = await loadMyLanguage();
  if (mine.ok) {
    const language = known(mine.data.own) ?? known(mine.data.company) ?? ENGLISH;
    return { language, isTheirs: true };
  }
  const kept = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  return { language: known(kept) ?? known(company) ?? ENGLISH, isTheirs: false };
});

/** The texts of an area for what the server writes itself, such as the title of a tab. */
export async function pageTexts<T>(
  words: Readonly<Record<AppLanguage, T>>,
  company?: AppLanguage,
): Promise<T> {
  return words[(await pageLanguage(company)).language];
}
