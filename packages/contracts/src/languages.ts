import { z } from 'zod';

/**
 * The languages the LMS has words for. English is the first one: it stands in for whatever has no
 * words yet. One that is added here needs its words everywhere, or the types fail.
 */
export const APP_LANGUAGES = ['en', 'es'] as const;
export const AppLanguage = z.enum(APP_LANGUAGES);
export type AppLanguage = z.infer<typeof AppLanguage>;

/** One that only a newer version knows counts as not chosen. */
const Chosen = AppLanguage.nullable().catch(null);

/** What the caller chose, and what their company did. Null: nobody has chosen. */
export const MyLanguage = z.object({ own: Chosen, company: Chosen });
export type MyLanguage = z.infer<typeof MyLanguage>;

/** Null: the language of the company again. */
export const MyLanguageBody = z.strictObject({ language: AppLanguage.nullable() });
export type MyLanguageBody = z.infer<typeof MyLanguageBody>;

/** The language of everyone who has not chosen one. */
export const CompanyLanguageBody = z.strictObject({ language: AppLanguage });
export type CompanyLanguageBody = z.infer<typeof CompanyLanguageBody>;
