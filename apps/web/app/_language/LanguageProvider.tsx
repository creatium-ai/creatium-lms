'use client';

import type { AppLanguage } from '@open-lms/contracts';
import { createContext, useContext, useEffect, type JSX, type ReactNode } from 'react';
import { ENGLISH, LANGUAGE_COOKIE, LANGUAGES } from './languages';

const YEAR_S = 60 * 60 * 24 * 365;
const Language = createContext<AppLanguage>(ENGLISH);

/** The texts of an area in the language of the page. */
export const useTexts = <T,>(words: Readonly<Record<AppLanguage, T>>): T =>
  words[useContext(Language)];

interface LanguageProviderProps {
  language: AppLanguage;
  children: ReactNode;
}

/** Everything inside is in this language. */
export const LanguageProvider = ({ language, children }: LanguageProviderProps): JSX.Element => (
  <Language value={language}>{children}</Language>
);

/** One part of a page in a language of its own, such as a company's sign-in page. */
export const InLanguage = ({ language, children }: LanguageProviderProps): JSX.Element => (
  <div lang={language} dir={LANGUAGES[language].dir} style={{ display: 'contents' }}>
    <LanguageProvider language={language}>{children}</LanguageProvider>
  </div>
);

/** Remembers the language for the sign-in page, where nobody knows yet who the person is. */
export function KeepLanguage({ language }: { language: AppLanguage }): null {
  useEffect(() => {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${LANGUAGE_COOKIE}=${language}; Path=/; Max-Age=${YEAR_S}; SameSite=Lax${secure}`;
  }, [language]);
  return null;
}
