import type { AppLanguage } from '@open-lms/contracts';

/** What stands in where nobody has chosen, and for an install with one language. */
export const ENGLISH: AppLanguage = 'en';

interface LanguageInfo {
  /** In the language itself, so that whoever needs it can find it. */
  name: string;
  /** Which way its lines run. */
  dir: 'ltr' | 'rtl';
}

export const LANGUAGES: Readonly<Record<AppLanguage, LanguageInfo>> = {
  en: { name: 'English', dir: 'ltr' },
  es: { name: 'Español', dir: 'ltr' },
};

/** The language this browser was last shown, for a page that is opened signed out. */
export const LANGUAGE_COOKIE = 'lms_language';
